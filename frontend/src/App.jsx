import { ArrowLeft, AudioLines, Bell, ChevronRight, Clock3, Hand, MessageCircle, Mic, MicOff, Play, Settings2, Square, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import catalog from '../../shared/sound-types.json'
import { AttentionDialog } from './components/AttentionDialog.jsx'
import { Detection } from './components/Detection.jsx'
import { History } from './components/History.jsx'
import { Preferences } from './components/Preferences.jsx'
import { Account } from './components/Account.jsx'
import { SignLanguage } from './components/SignLanguage.jsx'
import { Conversation } from './components/Conversation.jsx'
import { LearnLsp } from './components/LearnLsp.jsx'
import { restoreDetection } from './audio/detections.js'
import { useListening } from './audio/useListening.js'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from './firebase.js'
import { saveCloudDetection, watchCloudHistory } from './cloudHistory.js'

// Conserva las alertas guardadas antes del cambio de nombre.
const storageKey = 'ecosena-history-v1'
const maxHistory = 100
const preferenceKey = 'resuena-preferences-v1'
const defaults = { categories: Object.keys(catalog), attention: false, persistent: false, fullscreen: false, visual: true, vibrate: true }
const lessonKey = 'resuena-lsp-saludos-v1'
const pages = {
  conversar: { title: 'Conversar', description: 'Escribe para hacerte entender o lee lo que dice la otra persona.', icon: MessageCircle },
  sonidos: { title: 'Sonidos', description: 'Recibe avisos visuales de los sonidos que detecte Resuena.', icon: Bell },
  aprender: { title: 'Aprender LSP', description: 'Da tus primeros pasos en Lengua de Señas Peruana.', icon: Hand },
  ajustes: { title: 'Ajustes', description: 'Elige qué sonidos detectar y cómo recibir los avisos.', icon: Settings2 },
  historial: { title: 'Historial de sonidos', description: 'Consulta tus alertas recientes.', parent: 'sonidos' },
  'practica-lsp': { title: 'Cámara experimental', description: 'Prueba el reconocimiento de señas aisladas con tu cámara o un video.', parent: 'aprender' },
  cuenta: { title: 'Tu cuenta', description: 'Administra tu acceso y el historial de tu cuenta.', parent: 'ajustes' },
}
const previousRoutes = { inicio: 'sonidos', lsp: 'practica-lsp', configuracion: 'ajustes', transcripcion: 'conversar' }
const priorityOrder = { critical: 0, high: 1, normal: 2, info: 3 }

const sourceOptions = [
  { value: 'demo', label: 'Modo prueba' },
  { value: 'microphone', label: 'Micrófono' },
]

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

function readHistory(key) {
  const stored = readStored(key)
  return Array.isArray(stored) ? stored.map(restoreDetection).filter(Boolean).slice(0, maxHistory) : []
}

function formatElapsed(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function readPreferences() {
  const stored = readStored(preferenceKey)
  const preferences = { ...defaults }
  if (Array.isArray(stored?.categories)) preferences.categories = stored.categories.filter(type => Object.hasOwn(catalog, type))
  for (const key of Object.keys(defaults)) {
    if (typeof defaults[key] === 'boolean' && typeof stored?.[key] === 'boolean') preferences[key] = stored[key]
  }
  return preferences
}

function recordDetection(history, detection, pending) {
  const alreadyPending = history.some(item => item.pending === true &&
    item.type === detection.type && item.source === detection.source)
  const next = [{ ...detection, pending: pending && !alreadyPending }, ...history]
  if (next.length > maxHistory) next.splice(next.findLastIndex(item => item.pending !== true), 1)
  return next
}

function useSave(key, value) {
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // La aplicación conserva los datos en memoria si el almacenamiento está deshabilitado.
    }
  }, [key, value])
}

function currentPage() {
  const hash = window.location.hash.slice(1)
  if (Object.hasOwn(pages, hash)) return hash
  return Object.hasOwn(previousRoutes, hash) ? previousRoutes[hash] : 'conversar'
}

export default function App() {
  const [user, setUser] = useState(auth ? undefined : null)
  useEffect(() => auth ? onAuthStateChanged(auth, setUser) : undefined, [])
  if (user === undefined) return <main className="shell" role="status">Cargando sesión…</main>
  return <Resuena key={user?.uid ?? 'guest'} user={user} />
}

function Resuena({ user }) {
  const historyKey = user ? `${storageKey}:${user.uid}` : storageKey
  const [mode, setMode] = useState('demo')
  const [page, setPage] = useState(currentPage)
  const [history, setHistory] = useState(() => readHistory(historyKey))
  const [preferences, setPreferences] = useState(readPreferences)
  const [cloudHistory, setCloudHistory] = useState(null)
  const [cloudError, setCloudError] = useState('')
  const [accountMessage, setAccountMessage] = useState('')
  const [latest, setLatest] = useState(null)
  const [sessionStartedAt, setSessionStartedAt] = useState(null)
  const [sessionElapsed, setSessionElapsed] = useState(0)
  const [sessionDetectionCount, setSessionDetectionCount] = useState(0)
  const [minimized, setMinimized] = useState(null)
  const [transcript, setTranscript] = useState([])
  const [transcriptGap, setTranscriptGap] = useState(false)
  const [message, setMessage] = useState('')
  const [lessonPracticed, setLessonPracticed] = useState(() => readStored(lessonKey) === true)
  const lastDetection = useRef(null)
  const heading = useRef(null)
  const focusAfterNavigation = useRef(false)
  useSave(historyKey, history)
  useSave(preferenceKey, preferences)
  useSave(lessonKey, lessonPracticed)
  useEffect(() => {
    if (user && page === 'historial') {
      return watchCloudHistory(user.uid, setCloudHistory, () => setCloudError('No se pudo cargar el historial de la cuenta.'))
    }
  }, [user, page])
  useEffect(() => {
    function navigate() {
      const nextPage = currentPage()
      if (nextPage === page) heading.current?.focus()
      else {
        focusAfterNavigation.current = true
        setPage(nextPage)
      }
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [page])
  useEffect(() => {
    if (window.location.hash === '#transcripcion') {
      document.getElementById('transcription-heading')?.focus()
    } else if (focusAfterNavigation.current) {
      heading.current?.focus()
    }
    focusAfterNavigation.current = false
  }, [page])
  useEffect(() => {
    if (!sessionStartedAt || !running) return undefined
    const updateElapsed = () => setSessionElapsed(Math.floor((Date.now() - sessionStartedAt) / 1000))
    updateElapsed()
    const timer = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(timer)
  }, [sessionStartedAt, running])

  const { status, sessionMode, error, clearError, start, stop } = useListening({
    soundTypes: preferences.categories,
    onDetection(detection) {
      if (!detection || !preferences.categories.includes(detection.type)) {
        lastDetection.current = null
        setLatest(null)
        return
      }
      const previous = lastDetection.current
      if (previous?.type === detection.type && Date.parse(detection.detectedAt) - Date.parse(previous.detectedAt) < 8000) {
        setLatest(previous)
        return
      }
      lastDetection.current = detection
      setLatest(detection)
      setSessionDetectionCount(current => current + 1)
      const pending = detection.priority !== 'info' && (preferences.attention || preferences.persistent || preferences.fullscreen)
      setHistory(current => recordDetection(current, detection, pending))
      if (user && detection.source === 'gemini') {
        void saveCloudDetection(user.uid, detection).catch(() => {
          setAccountMessage('No se pudo guardar una detección en la nube. Sigue disponible en este navegador.')
        })
      }
      if (preferences.vibrate && detection.source === 'gemini' &&
          ['critical', 'high'].includes(detection.priority)) navigator.vibrate?.([150, 80, 150])
    },
    onTranscript(turns) {
      if (!turns) {
        setTranscriptGap(true)
      } else if (turns.length) {
        const segment = { id: crypto.randomUUID(), turns }
        setTranscript(current => [...current.slice(-99), segment])
      }
    },
  })

  const running = status !== 'idle'
  const transcribing = sessionMode === 'transcription'
  const active = status === 'active' && !transcribing
  const demo = mode === 'demo'
  const requesting = status === 'requesting' && !transcribing
  const micOn = active && !demo
  const MicIcon = micOn || requesting ? Mic : MicOff
  const ActionIcon = running ? Square : Play
  const statusLabel = transcribing ? 'Micrófono reservado para transcripción'
    : requesting ? 'Solicitando permiso' : demo && active ? 'Modo prueba activo'
      : micOn ? 'Micrófono activo' : 'Micrófono apagado'
  const listenHeading = requesting ? 'Esperando permiso' : active ? (demo ? 'Simulación en curso' : 'Escuchando el entorno') : 'Escucha detenida'
  const listenDescription = demo
    ? 'Recibe alertas de ejemplo con el micrófono apagado.'
    : 'Durante la escucha, se envían fragmentos de audio a Gemini para identificar sonidos.'
  const pendingAlerts = history.filter(item => item.pending === true).reverse()
    .sort((first, second) => priorityOrder[first.priority] - priorityOrder[second.priority])
  const pendingAlert = pendingAlerts[0]
  const { title: pageTitle, description: pageDescription, parent } = pages[page]
  const activeTab = parent ?? page

  function setPreference(key, value) {
    setPreferences(current => ({ ...current, [key]: value }))
    if (key === 'categories' && !value.length && running && !transcribing) toggleListening()
  }

  function acknowledge(id) {
    setHistory(current => current.map(item => item.id === id ? { ...item, pending: false } : item))
    setLatest(current => current?.id === id ? null : current)
  }

  function changeSource(event) {
    setMode(event.target.value)
    setLatest(null)
    clearError()
  }

  function toggleListening() {
    if (!running && !demo && (auth || import.meta.env.VITE_API_URL) && !user) {
      setAccountMessage('Inicia sesión con Google para usar el micrófono.')
      return
    }
    setLatest(null)
    lastDetection.current = null
    if (running) {
      stop()
      setSessionStartedAt(null)
    } else {
      setSessionDetectionCount(0)
      setSessionElapsed(0)
      setSessionStartedAt(Date.now())
      void start(mode)
    }
  }

  function toggleTranscription() {
    if (transcribing) {
      stop()
      return
    }
    setTranscript([])
    setTranscriptGap(false)
    void start('transcription')
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-row">
          <a className="brand" href="#conversar" aria-label="Resuena, inicio">
            <span className="brand-icon"><AudioLines size={23} aria-hidden="true" /></span>
            <span>Resuena</span>
          </a>
          <nav className="site-nav" aria-label="Navegación principal">
            {Object.entries(pages).filter(([, item]) => item.icon).map(([id, { icon: Icon, title }]) => (
                <a key={id} href={`#${id}`} aria-current={id === activeTab ? (parent ? 'location' : 'page') : undefined}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{title}</span>
                </a>
            ))}
          </nav>
          <a className="account-link" href="#cuenta" aria-current={page === 'cuenta' ? 'page' : undefined}>
            <UserRound size={18} aria-hidden="true" />
            <span>Cuenta</span>
          </a>
        </div>
      </header>

      <main className={`shell layout page-${page}`}>
        {parent && <a className="back-link" href={`#${parent}`}><ArrowLeft size={16} aria-hidden="true" /> {pages[parent].title}</a>}
        <div className="intro">
          <h1 ref={heading} tabIndex={-1}>{pageTitle}</h1>
          <p>{pageDescription}</p>
        </div>
        {page === 'cuenta' && auth && <Account user={user} onSignOut={stop} />}
        {page === 'cuenta' && !auth && (
          <section className="account-unavailable" role="status">
            <h2>Cuenta no disponible</h2>
            <p>Falta configurar Firebase para habilitar el inicio de sesión en esta instalación.</p>
          </section>
        )}
        {accountMessage && <div className="session-strip" role="status">
          <span>{accountMessage}</span>
          {!user && page !== 'cuenta' && <a href="#cuenta">Ir a tu cuenta</a>}
        </div>}

        {running && (transcribing ? page !== 'conversar' : page !== 'sonidos') && (
          <div className="session-strip" role="status">
            <span>{transcribing ? 'Sesión de transcripción en curso' : demo ? 'Simulación en curso' : 'Sesión de escucha en curso'}</span>
            <button className="secondary-button" onClick={stop}>Detener sesión</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {pendingAlert && (
          <section className="pending-section" aria-labelledby="pending-title">
            <h2 id="pending-title">Por revisar ({pendingAlerts.length})</h2>
            <div role="status"><Detection detection={pendingAlert} featured /></div>
            <div className="attention-actions">
              <button className="main-button" onClick={() => acknowledge(pendingAlert.id)}>Entendido</button>
              {preferences.fullscreen && minimized === pendingAlert.id && (
                <button className="secondary-button" onClick={() => setMinimized(null)}>Ver a pantalla completa</button>
              )}
            </div>
          </section>
        )}

        {page === 'sonidos' && (
          <div className="dashboard">
            <div className="primary">
            <section className={`monitor${active ? ' is-listening' : ''}`} aria-labelledby="monitor-heading">
              <div className="monitor-state">
                <span className="mic-icon">
                  <MicIcon size={25} strokeWidth={1.7} aria-hidden="true" />
                  {active && <span className="listen-bars" aria-hidden="true"><i /><i /><i /><i /></span>}
                </span>
                <div>
                  <div className="monitor-status" role="status" aria-atomic="true">
                    <div className={`mic-status${micOn ? ' is-on' : ''}`}><span aria-hidden="true" />{statusLabel}</div>
                    <h2 id="monitor-heading">{listenHeading}</h2>
                  </div>
                  <p className="monitor-copy">{listenDescription}</p>
                  {running && (
                    <div className="monitor-live-meta" aria-label="Resumen de la sesión activa">
                      <span>{formatElapsed(sessionElapsed)}</span>
                      <span>{sessionDetectionCount} {sessionDetectionCount === 1 ? 'detección' : 'detecciones'}</span>
                      <span>{preferences.categories.length} {preferences.categories.length === 1 ? 'sonido' : 'sonidos'}</span>
                    </div>
                  )}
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
                <button type="button" className={`main-button${running ? ' stop-button' : ''}`}
                  disabled={transcribing || (!running && preferences.categories.length === 0)} onClick={toggleListening}>
                  <ActionIcon size={17} aria-hidden="true" />
                  {requesting ? 'Cancelar solicitud' : running ? 'Detener escucha' : 'Activar escucha'}
                </button>
              </div>
            </section>
            {!preferences.categories.length && <p className="settings-description">Selecciona sonidos en <a href="#ajustes">Ajustes</a> para escuchar.</p>}
            {preferences.visual && !(pendingAlert && latest?.id === pendingAlert.id) && <section className="alert-panel" aria-labelledby="alert-heading">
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
            </section>}
            </div>
            <aside className="history-panel" aria-labelledby="attention-heading">
              <a className="feature-link" href="#historial">
                <span className="tool-icon tool-icon-write"><Clock3 size={22} aria-hidden="true" /></span>
                <span><strong>Historial de sonidos</strong><small>Revisa las detecciones guardadas.</small></span>
                <ChevronRight size={19} aria-hidden="true" />
              </a>
              <h2 id="attention-heading">Modo atención</h2>
              <p className="history-note">Las alertas críticas, altas y normales quedan pendientes hasta que las revises. La escucha continúa al cambiar de pantalla.</p>
              <label className="setting-row attention-toggle">
                <span>Activar modo atención</span>
                <input type="checkbox" checked={preferences.attention} onChange={event => setPreference('attention', event.target.checked)} />
              </label>
              <p className="sound-notice">La detección puede fallar o detenerse si bloqueas la pantalla. Mantén tus alertas habituales para emergencias.</p>
              <a className="back-link" href="#ajustes"><Settings2 size={17} aria-hidden="true" /> Elegir sonidos y avisos</a>
            </aside>
          </div>
        )}
        {page === 'historial' && (
          <>
            {user && <h2>En este dispositivo</h2>}
            <History history={history} />
            {user && (
              <section aria-labelledby="cloud-history-title">
                <h2 id="cloud-history-title">Historial de la cuenta</h2>
                {cloudError && <p role="status">{cloudError}</p>}
                {cloudHistory === null && !cloudError && <p role="status">Cargando historial de la cuenta…</p>}
                {cloudHistory?.length === 0 && <p>Todavía no hay detecciones del micrófono guardadas.</p>}
                {!!cloudHistory?.length && (
                  <ol className="history-list">
                    {cloudHistory.map(detection => <li key={detection.id}><Detection detection={detection} /></li>)}
                  </ol>
                )}
              </section>
            )}
          </>
        )}
        {page === 'ajustes' && (
          <>
            <Preferences preferences={preferences} onChange={setPreference} />
            <section className="privacy-settings" aria-labelledby="privacy-heading">
              <h2 id="privacy-heading">Permisos y cuenta</h2>
              <p>El navegador te pide acceso al micrófono o a la cámara cuando decides usarlos. Puedes cambiar esos permisos desde el icono junto a la dirección de Resuena.</p>
              <a className="back-link" href="#cuenta"><UserRound size={17} aria-hidden="true" /> Administrar tu cuenta</a>
            </section>
          </>
        )}
        {page === 'aprender' && <LearnLsp practiced={lessonPracticed} onPracticeChange={setLessonPracticed} />}
        {page === 'practica-lsp' && <SignLanguage />}
        {page === 'conversar' && (
          <Conversation message={message} onMessageChange={setMessage} running={running} transcribing={transcribing}
            status={status} onTranscribe={toggleTranscription} transcript={transcript} transcriptGap={transcriptGap}
            onClearTranscript={() => { setTranscript([]); setTranscriptGap(false) }} />
        )}
      </main>

      {preferences.fullscreen && pendingAlert && minimized !== pendingAlert.id && (
        <AttentionDialog key={pendingAlert.id} detection={pendingAlert}
          onDismiss={() => acknowledge(pendingAlert.id)} onMinimize={() => setMinimized(pendingAlert.id)} />
      )}

    </>
  )
}
