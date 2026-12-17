import { Captions, Eye, LockKeyhole, Mic, MicOff, PenLine, Trash2, Volume2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const quickPhrases = [
  '¿Puedes escribirlo aquí?',
  '¿Puedes repetirlo?',
  'Un momento, por favor.',
  'Muchas gracias.',
]

export function Conversation({ message, onMessageChange, running, transcribing, status, onTranscribe, transcript, transcriptGap, onClearTranscript }) {
  const messageInput = useRef(null)
  const display = useRef(null)
  const speech = useRef(null)
  const [speaking, setSpeaking] = useState(false)
  const [speechError, setSpeechError] = useState('')
  const text = message.trim()
  const canSpeak = typeof window.SpeechSynthesisUtterance === 'function' && !!window.speechSynthesis
  const preparing = status === 'loading-model' || status === 'requesting'
  const micStatus = { 'loading-model': 'Preparando el modelo…', requesting: 'Solicitando acceso al micrófono…', active: 'Transcripción en curso' }

  useEffect(() => () => {
    if (speech.current) {
      speech.current.onend = null
      speech.current.onerror = null
      window.speechSynthesis.cancel()
      speech.current = null
    }
  }, [])

  function changeMessage(value) {
    setSpeechError('')
    onMessageChange(value)
  }

  function usePhrase(phrase) {
    changeMessage(phrase)
    messageInput.current?.focus()
  }

  function toggleSpeech() {
    if (speech.current) {
      speech.current = null
      setSpeaking(false)
      window.speechSynthesis.cancel()
      return
    }
    setSpeechError('')
    const utterance = new SpeechSynthesisUtterance(text)
    const voices = window.speechSynthesis.getVoices()
    const voice = voices.find(item => item.lang.toLowerCase() === 'es-pe') ??
      voices.find(item => item.lang.toLowerCase().startsWith('es'))
    utterance.lang = voice?.lang ?? 'es-PE'
    if (voice) utterance.voice = voice
    function finish(event) {
      if (speech.current !== utterance) return
      speech.current = null
      setSpeaking(false)
      if (event.type === 'error' && !['canceled', 'interrupted'].includes(event.error)) {
        setSpeechError('No se pudo reproducir el mensaje. Puedes mostrarlo en pantalla.')
      }
    }
    utterance.onend = finish
    utterance.onerror = finish
    speech.current = utterance
    setSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  return (
    <div className="conversation-grid">
      <section className="compose-card" aria-labelledby="compose-heading">
        <div className="compose-body">
          <div className="tool-heading">
            <span className="tool-icon tool-icon-write"><PenLine size={23} aria-hidden="true" /></span>
            <div>
              <h2 id="compose-heading">Escribir y mostrar</h2>
              <p>Para que la otra persona pueda leer tu respuesta.</p>
            </div>
          </div>
          <label className="message-label" htmlFor="conversation-message">Tu mensaje</label>
          <div className="message-field">
            <textarea ref={messageInput} id="conversation-message" value={message} maxLength={500}
              onChange={event => changeMessage(event.target.value)} placeholder="Escribe aquí lo que quieres decir…" />
            <span className="message-count" aria-hidden="true">{message.length}/500</span>
          </div>
          <div className="compose-actions">
            <button className="main-button" type="button" disabled={!text} onClick={() => display.current?.showModal()}>
              <Eye size={18} aria-hidden="true" /> Mostrar en grande
            </button>
            {canSpeak && <button className="secondary-button" type="button" disabled={!speaking && !text} onClick={toggleSpeech}>
              <Volume2 size={18} aria-hidden="true" /> {speaking ? 'Detener voz' : 'Leer en voz alta'}
            </button>}
            <button className="icon-button" type="button" aria-label="Borrar mensaje" title="Borrar mensaje" disabled={!message} onClick={() => usePhrase('')}>
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
          {speechError && <p className="error" role="alert">{speechError}</p>}
        </div>
        <div className="quick-phrases">
          <h3>Frases rápidas</h3>
          <div className="phrase-list">
            {quickPhrases.map(phrase => <button type="button" key={phrase} onClick={() => usePhrase(phrase)}>{phrase}</button>)}
          </div>
        </div>
      </section>

      <section className="transcription-card" aria-labelledby="transcription-heading">
        <span className="tool-icon tool-icon-transcribe"><Captions size={25} aria-hidden="true" /></span>
        <h2 id="transcription-heading" tabIndex={-1}>Leer lo que dicen</h2>
        <p className="transcription-description">Convierte lo que dice la otra persona en texto en tu pantalla. La primera vez se descarga un modelo de voz; puede tardar según tu conexión.</p>
        <div className="mic-summary" role="status">
          <span className={transcribing ? 'mic-indicator is-active' : 'mic-indicator'} aria-hidden="true" />
          {transcribing ? micStatus[status] : 'Micrófono apagado'}
        </div>
        <button className={`main-button transcribe-button${transcribing ? ' stop-button' : ''}`} type="button"
          onClick={onTranscribe} disabled={running && !transcribing}>
          {transcribing ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
          {transcribing ? (preparing ? 'Cancelar' : 'Detener transcripción') : 'Iniciar transcripción'}
        </button>
        {running && !transcribing && <p className="settings-description">Detén la escucha de sonidos para transcribir.</p>}
        <p className="conversation-privacy"><LockKeyhole size={15} aria-hidden="true" /> <span>Pide permiso antes de transcribir. El audio se procesa en tu dispositivo y el texto se borra al recargar o cerrar la página.</span></p>
        {(transcribing || transcript.length > 0 || transcriptGap) && (
          <div className="transcript-results">
            <h3>Transcripción</h3>
            <p className="settings-description">El texto puede contener errores.</p>
            {transcript.length > 0 && !transcribing && (
              <button className="secondary-button" type="button" onClick={onClearTranscript}>Borrar texto</button>
            )}
            {transcriptGap && <p role="status">Se omitieron fragmentos mientras se procesaba el audio anterior.</p>}
            <div className="transcript-stream" role="log" aria-label="Fragmentos transcritos" tabIndex={0}>
              {!transcript.length && <p className="settings-description">Aún no hay texto transcrito.</p>}
              {transcript.map(segment => <div key={segment.id} className="transcript-segment">
                {segment.turns.map(({ text: line }, index) => <p key={index}>{line}</p>)}
              </div>)}
            </div>
          </div>
        )}
      </section>

      <dialog ref={display} className="message-dialog" aria-label="Mensaje en grande">
        <button className="secondary-button" type="button" autoFocus onClick={() => display.current?.close()}>
          <X size={20} aria-hidden="true" /> Volver a editar
        </button>
        <p>{text}</p>
      </dialog>
    </div>
  )
}
