import { BellRing, CarFront, CircleAlert, MessageCircle, Siren, Wind } from 'lucide-react'
import contexts from '../../../shared/sound-contexts.json'

export const soundIcons = { emergency_alarm: Siren, doorbell: BellRing, vehicle_horn: CarFront, voice: MessageCircle, strong_impact: CircleAlert, ambient: Wind }
const priorityLabels = { critical: 'Crítica', high: 'Alta', normal: 'Normal', info: 'Informativa' }
const confidenceLabels = { high: 'alta', medium: 'media', low: 'baja' }
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', hour12: false })
const seconds = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })

export function Detection({ detection, featured = false }) {
  const Icon = soundIcons[detection.type]
  const date = new Date(detection.detectedAt)
  return (
    <div className={`detection ${detection.priority}${featured ? ' featured' : ''}`}>
      <span className="detection-icon"><Icon size={featured ? 25 : 20} aria-hidden="true" /></span>
      <div className="detection-copy">
        <strong>{detection.label}</strong>
        <span>
          <time dateTime={detection.detectedAt} title={dateTime.format(date)}>{featured ? clock.format(date) : dateTime.format(date)}</time>
          {detection.source === 'demo' && ' · Simulada'}
          {detection.durationMs && ` · ≈ ${seconds.format(detection.durationMs / 1000)} s`}
        </span>
        {detection.context && <p className="detection-context">
          {contexts[detection.context].label}
          <span>Confianza del modelo: {confidenceLabels[detection.confidence]}</span>
        </p>}
      </div>
      <span className="priority">{priorityLabels[detection.priority]}<span className="sr-only"> (prioridad)</span></span>
    </div>
  )
}
