import catalog from '../../../shared/sound-types.json'
import contexts from '../../../shared/sound-contexts.json'
import { auth } from '../firebase.js'

const apiOrigin = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

export const demoSequence = [
  ['doorbell', 900, 'door_activity', 'medium'],
  ['vehicle_horn', 1300],
  [null],
  ['voice', 1800, 'person_calling', 'medium'],
  ['emergency_alarm', 2700, 'repeating_alarm', 'high'],
  ['strong_impact', 600],
  ['ambient', 3000],
  [null],
]

export function demoDetection([type, durationMs, context = null, confidence = null]) {
  return type ? {
    id: crypto.randomUUID(),
    type,
    ...catalog[type],
    detectedAt: new Date().toISOString(),
    source: 'demo',
    durationMs,
    context,
    confidence,
  } : null
}

function hasDetectionIdentity(value) {
  return typeof value?.id === 'string' && Object.hasOwn(catalog, value.type) &&
    typeof value.detectedAt === 'string' && Number.isFinite(Date.parse(value.detectedAt)) &&
    ['demo', 'gemini'].includes(value.source)
}

export function isDetection(value) {
  return hasDetectionIdentity(value) &&
    value.label === catalog[value.type].label && value.priority === catalog[value.type].priority &&
    (value.durationMs === null || Number.isInteger(value.durationMs) && value.durationMs > 0 && value.durationMs <= 4000) &&
    (value.context === null && value.confidence === null ||
      Object.hasOwn(contexts, value.context) && contexts[value.context].types.includes(value.type) &&
      ['low', 'medium', 'high'].includes(value.confidence))
}

export function restoreDetection(value) {
  if (!hasDetectionIdentity(value)) return null
  const upgraded = { durationMs: null, context: null, confidence: null, ...value, ...catalog[value.type] }
  return isDetection(upgraded) ? upgraded : null
}

async function analyze(path, audioBase64, signal, extra = {}) {
  const user = auth?.currentUser
  const token = await user?.getIdToken()
  signal.throwIfAborted()
  if (auth?.currentUser !== user || (apiOrigin && !token)) throw new Error('Inicia sesión para usar el micrófono.')
  const response = await fetch(`${apiOrigin}${path}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ mimeType: 'audio/wav', audioBase64, ...extra }),
  })
  const data = await response.json().catch(() => null)
  if (auth?.currentUser !== user) throw new Error('La sesión de la cuenta cambió. Vuelve a activar el micrófono.')
  if (!response.ok) throw new Error(data?.error?.message ?? 'No pudimos conectar con el servidor de audio.')
  return data
}

export async function classify(audioBase64, signal, soundTypes) {
  const data = await analyze('/api/classify', audioBase64, signal, { soundTypes })
  if (data?.detection === null) return null
  if (isDetection(data?.detection) && data.detection.source === 'gemini') return data.detection
  throw new Error('El servidor devolvió una detección inválida.')
}

export async function transcribe(audioBase64, signal) {
  const data = await analyze('/api/transcribe', audioBase64, signal)
  if (Array.isArray(data?.turns) && data.turns.every(turn =>
    Number.isInteger(turn?.speaker) && turn.speaker >= 0 && typeof turn.text === 'string')) return data.turns
  throw new Error('El servidor devolvió una transcripción inválida.')
}
