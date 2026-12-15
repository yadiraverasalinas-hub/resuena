import { Camera, CameraOff, Check, CircleHelp, ScanFace, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const stages = [
  { title: 'Cámara en vivo', description: 'Captura de video en este dispositivo.', state: 'ready' },
  { title: 'Detección corporal y facial', description: 'Manos, rostro, articulaciones y orientación con MediaPipe Holistic.', state: 'waiting' },
  { title: 'Reconocimiento temporal', description: 'Un modelo entrenado analizará secuencias de señas LSP.', state: 'waiting' },
  { title: 'Traducción', description: 'La seña reconocida se expresará en español.', state: 'waiting' },
]

export function SignLanguage() {
  const [cameraStatus, setCameraStatus] = useState('idle')
  const [error, setError] = useState('')
  const [stream, setStream] = useState(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      streamRef.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream
    return () => {
      if (videoRef.current) videoRef.current.srcObject = null
    }
  }, [stream])

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite usar la cámara aquí. Abre Resuena con HTTPS o en localhost.')
      return
    }

    setError('')
    setCameraStatus('requesting')
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      })
      if (!mounted.current) {
        nextStream.getTracks().forEach(track => track.stop())
        return
      }
      streamRef.current = nextStream
      setStream(nextStream)
      setCameraStatus('active')
    } catch (cameraError) {
      if (!mounted.current) return
      setCameraStatus('idle')
      setError(cameraError.name === 'NotAllowedError'
        ? 'No se concedió permiso para la cámara. Puedes habilitarlo en los ajustes del navegador e intentarlo de nuevo.'
        : cameraError.name === 'NotFoundError'
          ? 'No se encontró una cámara disponible en este dispositivo.'
          : 'No se pudo iniciar la cámara. Revisa que esté disponible y vuelve a intentarlo.')
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    setStream(null)
    setCameraStatus('idle')
  }

  const cameraActive = cameraStatus === 'active'
  const requesting = cameraStatus === 'requesting'

  return (
    <div className="lsp-layout">
      <section className="lsp-camera-card" aria-labelledby="lsp-camera-title">
        <div className="lsp-section-heading">
          <div>
            <span className="lsp-eyebrow">Prueba de cámara</span>
            <h2 id="lsp-camera-title">Encuadra tus manos y rostro</h2>
          </div>
          <span className={`lsp-camera-state${cameraActive ? ' is-active' : ''}`} role="status">
            <span aria-hidden="true" />
            {requesting ? 'Solicitando permiso' : cameraActive ? 'Cámara activa' : 'Cámara apagada'}
          </span>
        </div>

        <div className={`lsp-video-frame${cameraActive ? ' has-video' : ''}`}>
          {cameraActive ? (
            <video ref={videoRef} autoPlay muted playsInline aria-label="Vista previa de la cámara frontal" />
          ) : (
            <div className="lsp-video-placeholder">
              <Camera size={32} strokeWidth={1.6} aria-hidden="true" />
              <strong>{requesting ? 'Esperando permiso…' : 'Tu vista aparecerá aquí'}</strong>
              <span>La cámara solo se activa cuando tú lo indicas.</span>
            </div>
          )}
        </div>

        <div className="lsp-camera-actions">
          {!cameraActive ? (
            <button type="button" className="main-button" onClick={startCamera} disabled={requesting}>
              <Camera size={18} aria-hidden="true" />
              {requesting ? 'Solicitando permiso…' : 'Activar cámara'}
            </button>
          ) : (
            <button type="button" className="secondary-button" onClick={stopCamera}>
              <CameraOff size={18} aria-hidden="true" />
              Detener cámara
            </button>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="lsp-privacy">La vista previa se procesa en el navegador; en esta versión no se graba ni se envía video.</p>
      </section>

      <section className="lsp-pipeline" aria-labelledby="lsp-pipeline-title">
        <div className="lsp-section-heading">
          <div>
            <span className="lsp-eyebrow">Cómo funcionará</span>
            <h2 id="lsp-pipeline-title">Del movimiento al texto</h2>
          </div>
        </div>
        <ol className="lsp-stages">
          {stages.map(({ title, description, state }, index) => {
            const complete = index === 0 && cameraActive
            const Icon = index === 0 ? Camera : index === 1 ? ScanFace : index === 2 ? Sparkles : CircleHelp
            return (
              <li key={title} className={complete ? 'is-complete' : ''}>
                <span className="lsp-stage-icon" aria-hidden="true">
                  {complete ? <Check size={18} /> : <Icon size={18} />}
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                  {state === 'waiting' && <span className="lsp-stage-status">Pendiente de integrar</span>}
                </div>
              </li>
            )
          })}
        </ol>
        <p className="lsp-next-step">La cámara ya puede probarse. Para traducir se necesita integrar el detector, preparar un dataset LSP consentido y entrenar y validar el modelo temporal.</p>
      </section>
    </div>
  )
}
