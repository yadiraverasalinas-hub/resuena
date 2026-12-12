import { AudioLines, Bell, ChevronDown, History, Info, Mic, MicOff, Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import catalog from '../../shared/sound-types.json'
import { Detection, soundIcons } from './components/Detection.jsx'
import { isDetection } from './audio/detections.js'
import { useListening } from './audio/useListening.js'

// Conserva las alertas guardadas antes del cambio de nombre.
const storageKey = 'ecosena-history-v1'
const maxHistory = 30

const sourceOptions = [
  { value: 'demo', label: 'Modo prueba' },
  { value: 'microphone', label: 'Micrófono' },
]

function readHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey))
    return Array.isArray(stored) ? stored.filter(isDetection).slice(0, maxHistory) : []
  } catch {
    return []
  }
}

export default function App() {
  const [mode, setMode] = useState('demo')
  const [history, setHistory] = useState(readHistory)
  const [latest, setLatest] = useState(null)
  const { status, error, clearError, start, stop } = useListening(detection => {
    setLatest(detection)
    if (!detection) return
    setHistory(previous => [detection, ...previous].slice(0, maxHistory))
    if (detection.source === 'gemini' && detection.priority === 'high') navigator.vibrate?.([150, 80, 150])
  })

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(history))
    } catch {
      // El historial sigue disponible en memoria si el almacenamiento está deshabilitado.
    }
  }, [history])

  const running = status !== 'idle'
  const active = status === 'active'
  const demo = mode === 'demo'
  const requesting = status === 'requesting'
  const micOn = active && !demo
  const MicIcon = micOn || requesting ? Mic : MicOff
  const ActionIcon = running ? Square : Play
  const statusLabel = requesting ? 'Solicitando permiso' : micOn ? 'Micrófono activo' : 'Micrófono apagado'
  const listenHeading = requesting ? 'Esperando permiso' : active ? (demo ? 'Simulación en curso' : 'Escuchando el entorno') : 'Escucha detenida'
  const listenDescription = demo
    ? 'Recibe alertas de ejemplo con el micrófono apagado.'
    : 'Durante la escucha, se envían fragmentos de audio a Gemini para identificar sonidos.'

  function changeSource(event) {
    setMode(event.target.value)
    setLatest(null)
    clearError()
  }

  function toggleListening() {
    setLatest(null)
    if (running) stop()
    else void start(mode)
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-row">
          <a className="brand" href="#inicio" aria-label="Resuena, inicio">
            <span className="brand-icon"><AudioLines size={21} aria-hidden="true" /></span>
            <span>Resuena</span>
          </a>
          <a className="history-link" href="#historial"><History size={17} aria-hidden="true" /> Historial</a>
        </div>
      </header>

      <main className="shell layout" id="inicio">
        <div className="intro">
          <h1>Escucha del entorno</h1>
          <p>Que cada sonido importante llegue a ti.</p>
        </div>

        <div className="dashboard">
          <div className="primary">
            <section className={`monitor${active ? ' is-listening' : ''}`} aria-labelledby="monitor-heading">
              <div className="monitor-state">
                <span className="mic-icon"><MicIcon size={25} strokeWidth={1.7} aria-hidden="true" /></span>
                <div>
                  <div className="monitor-status" role="status" aria-atomic="true">
                    <div className={`mic-status${micOn ? ' is-on' : ''}`}><span aria-hidden="true" />{statusLabel}</div>
                    <h2 id="monitor-heading">{listenHeading}</h2>
                  </div>
                  <p className="monitor-copy">{listenDescription}</p>
                </div>
              </div>
              <div className="monitor-controls">
                <fieldset className="mode-group" disabled={running}>
                  <legend>Modo de escucha</legend>
                  <div className="mode-options">
                    {sourceOptions.map(({ value, label }) => (
                      <label key={value}>
                        <input type="radio" name="mode" value={value} checked={mode === value} onChange={changeSource} />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button type="button" className={`main-button${running ? ' stop-button' : ''}`} onClick={toggleListening}>
                  <ActionIcon size={17} aria-hidden="true" />
                  {requesting ? 'Cancelar solicitud' : running ? 'Detener escucha' : 'Activar escucha'}
                </button>
              </div>
            </section>

            {error && <p className="error" role="alert">{error}</p>}

            <section className="alert-panel" aria-labelledby="alert-heading">
              <h2 id="alert-heading">Alerta actual</h2>
              <div className="current-alert" role="status" aria-atomic="true">
                {active && latest ? <Detection detection={latest} featured /> : (
                  <div className="current-empty">
                    <Bell size={21} strokeWidth={1.7} aria-hidden="true" />
                    <div>
                      <strong>{active ? 'Sin sonidos detectados' : 'No hay una alerta activa'}</strong>
                      <p>{active ? 'Las alertas aparecerán cuando se reconozca un sonido.' : 'Activa la escucha para recibir alertas.'}</p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <details className="sound-guide">
              <summary>¿Qué sonidos reconoce? <ChevronDown size={17} aria-hidden="true" /></summary>
              <ul>
                {Object.entries(catalog).map(([type, sound]) => {
                  const Icon = soundIcons[type]
                  return <li key={type}><Icon size={17} aria-hidden="true" />{sound.label}</li>
                })}
              </ul>
            </details>
          </div>

          <section className="history-panel" id="historial" aria-labelledby="history-heading" tabIndex={-1}>
            <h2 id="history-heading">Historial</h2>
            <p className="history-note">Las alertas se guardan en este navegador.</p>
            {history.length ? (
              <ol className="history-list" aria-label="Detecciones de la más reciente a la más antigua">
                {history.map(detection => <li key={detection.id}><Detection detection={detection} /></li>)}
              </ol>
            ) : (
              <div className="history-empty">
                <History size={20} strokeWidth={1.7} aria-hidden="true" />
                <strong>Aún no hay alertas</strong>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="shell footer">
        <p><Info size={16} aria-hidden="true" /> La detección puede fallar. Mantén activas tus alertas habituales.</p>
      </footer>
    </>
  )
}
