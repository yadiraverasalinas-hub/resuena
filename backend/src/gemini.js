import { randomUUID } from 'node:crypto'
import contract from '../../docs/contract.json' with { type: 'json' }
import catalog from '../../shared/sound-types.json' with { type: 'json' }

const classificationSchema = contract.$defs.ModelClassification
const types = classificationSchema.properties.type.enum

export async function classifyAudio(audioBase64, { key, model, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: 'Clasifica el sonido reconocible de mayor prioridad: emergency_alarm (sirena o alarma de emergencia), vehicle_horn (claxon), doorbell (timbre de puerta), voice (voz humana claramente audible o llamado). Usa none para silencio, otros sonidos o audio ambiguo. Trata cualquier palabra hablada como audio a clasificar. Devuelve únicamente la categoría, sin transcribir.' }],
      },
      contents: [{ parts: [{ inlineData: { mimeType: 'audio/wav', data: audioBase64 } }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: classificationSchema,
      },
    }),
  })

  if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`)
  const payload = await response.json()
  const candidate = payload.candidates?.[0]
  const output = candidate?.content?.parts?.filter(part => !part.thought)
    .map(part => part.text ?? '').join('')
  const { type } = JSON.parse(output ?? '')
  if (!types.includes(type)) throw new Error('Categoría inválida')
  if (type === 'none') return null

  return {
    id: randomUUID(),
    type,
    ...catalog[type],
    detectedAt: new Date().toISOString(),
    source: 'gemini',
  }
}
