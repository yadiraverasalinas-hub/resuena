import { BellRing, CarFront, MessageCircle, Siren } from 'lucide-react'

export const soundIcons = { emergency_alarm: Siren, doorbell: BellRing, vehicle_horn: CarFront, voice: MessageCircle }
const priorityLabels = { high: 'alta', medium: 'media', low: 'baja' }
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', hour12: false })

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
        </span>
      </div>
      <span className="priority">Prioridad {priorityLabels[detection.priority]}</span>
    </div>
  )
}
