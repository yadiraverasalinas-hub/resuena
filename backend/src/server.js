import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { classifyAudio } from './gemini.js'

const app = express()
const port = Number(process.env.PORT || 3001)
const key = process.env.GEMINI_API_KEY?.trim()
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
const maxBase64Length = 2_100_000
const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url))

app.disable('x-powered-by')
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

function validAudio(audioBase64) {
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
    wav.readUInt32LE(40) === dataSize && dataSize <= sampleRate * 2 * 4
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', geminiConfigured: Boolean(key) }))

app.post('/api/classify', express.json({ limit: '2200kb' }), async (req, res) => {
  if (!req.is('application/json')) return sendError(res, 415, 'INVALID_CONTENT_TYPE', 'Usa application/json.')
  const { mimeType, audioBase64 } = req.body ?? {}
  if (mimeType !== 'audio/wav' || !validAudio(audioBase64)) {
    return sendError(res, 400, 'INVALID_AUDIO', 'Envía un WAV PCM mono de 16 bits de hasta 4 segundos en Base64.')
  }
  if (!key) return sendError(res, 503, 'GEMINI_NOT_CONFIGURED', 'Configura Gemini en el servidor o utiliza el modo prueba.')

  const controller = new AbortController()
  const cancel = () => controller.abort()
  res.once('close', cancel)
  try {
    const detection = await classifyAudio(audioBase64, { key, model, signal: controller.signal })
    res.json({ detection })
  } catch (error) {
    if (controller.signal.aborted) return
    if (error.name === 'TimeoutError') {
      return sendError(res, 504, 'CLASSIFICATION_TIMEOUT', 'La clasificación tardó demasiado. Intenta de nuevo.')
    }
    return sendError(res, 502, 'CLASSIFICATION_FAILED', 'Gemini no pudo clasificar el audio. Revisa la configuración y la cuota.')
  } finally {
    res.off('close', cancel)
  }
})

app.use('/api', (_req, res) => sendError(res, 404, 'NOT_FOUND', 'Ruta de API desconocida.'))
if (existsSync(dist)) app.use(express.static(dist))

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status === 413) return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'El fragmento de audio es demasiado grande.')
  if (error.status === 400) return sendError(res, 400, 'INVALID_JSON', 'El cuerpo JSON no es válido.')
  if (error.status === 415) return sendError(res, 415, 'INVALID_CONTENT_TYPE', 'Codificación de la solicitud incompatible.')
  return sendError(res, 500, 'SERVER_ERROR', 'Ocurrió un error en el servidor.')
})

app.listen(port, '127.0.0.1', () => {
  console.log(`Resuena → http://127.0.0.1:${port}`)
})
