import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { classifyAudio, transcribeAudio } from './gemini.js'
import catalog from '../../shared/sound-types.json' with { type: 'json' }

const app = express()
const port = Number(process.env.PORT || 3001)
const onRender = process.env.RENDER === 'true'
const host = onRender ? '0.0.0.0' : '127.0.0.1'
const corsOrigin = process.env.CORS_ORIGIN?.trim()
const projectId = process.env.FIREBASE_PROJECT_ID?.trim()
const firebaseAuth = projectId ? getAuth(initializeApp({ projectId })) : null
const key = process.env.GEMINI_API_KEY?.trim()
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
const maxBase64Length = 2_100_000
const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))

app.disable('x-powered-by')
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  res.vary('Origin')
  if (corsOrigin && req.get('Origin') === corsOrigin) {
    res.set('Access-Control-Allow-Origin', corsOrigin)
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      return res.sendStatus(204)
    }
  }
  next()
})

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

const audioRequests = new Map()
const rateWindowMs = 60_000
setInterval(() => {
  const now = Date.now()
  for (const [uid, window] of audioRequests) {
    if (window.expiresAt <= now) audioRequests.delete(uid)
  }
}, rateWindowMs).unref()

async function requireAudioSession(req, res, next) {
  if (!firebaseAuth) {
    if (!onRender) return next()
    return sendError(res, 503, 'AUTH_NOT_CONFIGURED', 'Configura Firebase en el servidor para habilitar el micrófono.')
  }

  const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return sendError(res, 401, 'AUTH_REQUIRED', 'Inicia sesión para usar el micrófono.')

  let uid
  try {
    uid = (await firebaseAuth.verifyIdToken(token)).uid
  } catch {
    return sendError(res, 401, 'AUTH_REQUIRED', 'La sesión no es válida. Vuelve a iniciar sesión.')
  }

  const now = Date.now()
  let window = audioRequests.get(uid)
  if (!window || window.expiresAt <= now) {
    window = { count: 0, expiresAt: now + rateWindowMs }
    audioRequests.set(uid, window)
  }
  if (window.count >= 30) {
    res.set('Retry-After', String(Math.ceil((window.expiresAt - now) / 1000)))
    return sendError(res, 429, 'RATE_LIMITED', 'Enviaste demasiados fragmentos. Intenta de nuevo en unos segundos.')
  }
  window.count += 1
  next()
}

function readAudioDuration(audioBase64) {
  if (typeof audioBase64 !== 'string' || audioBase64.length > maxBase64Length ||
      audioBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) return false
  const wav = Buffer.from(audioBase64, 'base64')
  if (wav.length <= 44 || wav.toString('ascii', 0, 4) !== 'RIFF' ||
      wav.toString('ascii', 8, 16) !== 'WAVEfmt ' || wav.readUInt32LE(16) !== 16 ||
      wav.toString('ascii', 36, 40) !== 'data') return false
  const sampleRate = wav.readUInt32LE(24)
  const dataSize = wav.length - 44
  return wav.readUInt32LE(4) === wav.length - 8 &&
    wav.readUInt16LE(20) === 1 && wav.readUInt16LE(22) === 1 &&
    sampleRate >= 8000 && sampleRate <= 192000 &&
    wav.readUInt32LE(28) === sampleRate * 2 && wav.readUInt16LE(32) === 2 &&
    wav.readUInt16LE(34) === 16 && dataSize % 2 === 0 &&
    wav.readUInt32LE(40) === dataSize && dataSize <= sampleRate * 2 * 4 &&
    Math.max(1, Math.round(dataSize / (sampleRate * 2) * 1000))
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', geminiConfigured: Boolean(key) }))

const audioJson = express.json({ limit: '2200kb' })

function audioEndpoint(analyze, classify) {
  return async (req, res) => {
    if (!req.is('application/json')) return sendError(res, 415, 'INVALID_CONTENT_TYPE', 'Usa application/json.')
    const { mimeType, audioBase64, soundTypes = Object.keys(catalog) } = req.body ?? {}
    const durationMs = readAudioDuration(audioBase64)
    if (mimeType !== 'audio/wav' || !durationMs) {
      return sendError(res, 400, 'INVALID_AUDIO', 'Envía un WAV PCM mono de 16 bits de hasta 4 segundos en Base64.')
    }
    if (classify && (!Array.isArray(soundTypes) || !soundTypes.length ||
        soundTypes.length > Object.keys(catalog).length || new Set(soundTypes).size !== soundTypes.length ||
        !soundTypes.every(type => typeof type === 'string' && Object.hasOwn(catalog, type)))) {
      return sendError(res, 400, 'INVALID_SOUND_TYPES', 'Selecciona categorías de sonido válidas.')
    }
    if (!key) return sendError(res, 503, 'GEMINI_NOT_CONFIGURED', 'Configura Gemini en el servidor o utiliza el modo prueba.')

    const controller = new AbortController()
    const cancel = () => controller.abort()
    res.once('close', cancel)
    try {
      const result = await analyze(audioBase64, { key, model, signal: controller.signal }, durationMs, soundTypes)
      res.json(result)
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.name === 'TimeoutError') {
        return sendError(res, 504, 'CLASSIFICATION_TIMEOUT', 'El análisis de audio tardó demasiado. Intenta de nuevo.')
      }
      return sendError(res, 502, 'CLASSIFICATION_FAILED', 'Gemini no pudo analizar el audio. Revisa la configuración y la cuota.')
    } finally {
      res.off('close', cancel)
    }
  }
}

app.post('/api/classify', requireAudioSession, audioJson, audioEndpoint(async (...args) => ({ detection: await classifyAudio(...args) }), true))
app.post('/api/transcribe', requireAudioSession, audioJson, audioEndpoint(transcribeAudio, false))

app.use('/api', (_req, res) => sendError(res, 404, 'NOT_FOUND', 'Ruta de API desconocida.'))
if (existsSync(dist)) app.use(express.static(dist))

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status === 413) return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'El fragmento de audio es demasiado grande.')
  if (error.status === 400) return sendError(res, 400, 'INVALID_JSON', 'El cuerpo JSON no es válido.')
  if (error.status === 415) return sendError(res, 415, 'INVALID_CONTENT_TYPE', 'Codificación de la solicitud incompatible.')
  return sendError(res, 500, 'SERVER_ERROR', 'Ocurrió un error en el servidor.')
})

app.listen(port, host, () => {
  console.log(`Resuena → http://${host}:${port}`)
})
