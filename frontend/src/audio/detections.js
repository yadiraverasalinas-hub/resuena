import catalog from '../../../shared/sound-types.json'

export const demoSequence = ['doorbell', 'vehicle_horn', null, 'voice', 'emergency_alarm', null]

export function demoDetection(type) {
  return type ? {
    id: crypto.randomUUID(),
    type,
    ...catalog[type],
    detectedAt: new Date().toISOString(),
    source: 'demo',
  } : null
}

export function isDetection(value) {
  return typeof value?.id === 'string' && Object.hasOwn(catalog, value.type) &&
    value.label === catalog[value.type].label && value.priority === catalog[value.type].priority &&
    typeof value.detectedAt === 'string' && Number.isFinite(Date.parse(value.detectedAt)) &&
    ['demo', 'gemini'].includes(value.source)
}

export async function classify(audioBase64, signal) {
  const response = await fetch('/api/classify', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mimeType: 'audio/wav', audioBase64 }),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error?.message ?? 'No pudimos conectar con el servidor de clasificación.')
  if (data?.detection === null) return null
  if (isDetection(data?.detection) && data.detection.source === 'gemini') return data.detection
  throw new Error('El servidor devolvió una detección inválida.')
}
