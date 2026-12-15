import { Camera, CameraOff, Check, CircleHelp, ScanFace, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const wasmPath = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm'
const modelPath = 'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task'
const inferenceInterval = 100

const stages = [
  { title: 'Cámara en vivo', description: 'Captura de video en este dispositivo.' },
  { title: 'Detección corporal y facial', description: 'Manos, rostro, articulaciones y orientación con MediaPipe Holistic.' },
  { title: 'Reconocimiento temporal', description: 'Hay un piloto offline de siete glosas; su 43,1 % de acierto no basta para usarlo en vivo.' },
  { title: 'Traducción', description: 'La seña reconocida se expresará en español.' },
]

const datasets = [
  {
    name: 'PUCP-DGI156 · PeruSIL',
    detail: 'Videos segmentados, subtítulos SRT y keypoints de 27 puntos. Licencia CC0 1.0.',
    fit: 'Candidato piloto: revisar el esquema de puntos y la alineación de las anotaciones.',
    url: 'https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS',
    label: 'Ver dataset PUCP-DGI156',
  },
  {
    name: 'PUCP 305 glosas',
    detail: 'Videos y anotaciones ELAN con señas y oraciones de ejemplo. CC BY-NC 4.0; solo investigación.',
    fit: 'Requiere solicitar acceso y confirmar que el uso previsto cumple sus términos.',
    url: 'https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/JU4OLG',
    label: 'Ver dataset PUCP 305',
  },
  {
    name: 'VideoLSP10',
    detail: '600 videos de 10 frases grabados con Kinect v1 y 25 participantes. CC BY-NC 4.0.',
    fit: 'Útil como referencia; sus datos RGB-D y esqueletos no coinciden con la cámara móvil.',
    url: 'https://github.com/videoLSP/VideoLSP10',
    label: 'Ver dataset VideoLSP10',
  },
]

function drawConnections(context, landmarks, connections, width, height) {
  if (!landmarks?.length) return
  context.beginPath()
  for (const { start, end } of connections) {
    const first = landmarks[start]
    const second = landmarks[end]
    if (!first || !second) continue
    context.moveTo(first.x * width, first.y * height)
    context.lineTo(second.x * width, second.y * height)
  }
  context.stroke()
}

function drawPoints(context, landmarks, width, height, radius) {
  if (!landmarks?.length) return
  context.beginPath()
  for (const point of landmarks) {
    context.moveTo(point.x * width + radius, point.y * height)
    context.arc(point.x * width, point.y * height, radius, 0, Math.PI * 2)
  }
  context.fill()
}

export function SignLanguage() {
  const [cameraStatus, setCameraStatus] = useState('idle')
  const [detectionStatus, setDetectionStatus] = useState('idle')
  const [detectedPointCount, setDetectedPointCount] = useState(0)
  const [error, setError] = useState('')
  const [stream, setStream] = useState(null)
  const [videoDimensions, setVideoDimensions] = useState(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const animationFrameRef = useRef(null)
  const initializationRef = useRef(0)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      initializationRef.current += 1
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
      landmarkerRef.current?.close()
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
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      if (!mounted.current) {
        nextStream.getTracks().forEach(track => track.stop())
        return
      }
      setVideoDimensions(null)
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

  function startDetectionLoop(landmarker, HolisticLandmarker) {
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!video || !canvas || !context) {
      throw new Error('No se pudo preparar la vista para dibujar los puntos clave.')
    }

    let lastVideoTime = -1
    let lastInferenceAt = 0
    let lastSummaryAt = 0
    const processFrame = timestamp => {
      if (landmarkerRef.current !== landmarker) return
      if (video.readyState >= 2 && video.currentTime !== lastVideoTime && timestamp - lastInferenceAt >= inferenceInterval) {
        lastVideoTime = video.currentTime
        lastInferenceAt = timestamp
        try {
          landmarker.detectForVideo(video, timestamp, result => {
            const width = video.videoWidth
            const height = video.videoHeight
            if (!width || !height) return
            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width
              canvas.height = height
            }

            context.setTransform(1, 0, 0, 1, 0, 0)
            context.clearRect(0, 0, width, height)
            context.setTransform(-1, 0, 0, 1, width, 0)
            context.lineWidth = Math.max(2, width / 320)

            const face = result.faceLandmarks[0]
            const pose = result.poseLandmarks[0]
            const leftHand = result.leftHandLandmarks[0]
            const rightHand = result.rightHandLandmarks[0]

            context.strokeStyle = '#80d8f2'
            drawConnections(context, face, HolisticLandmarker.FACE_LANDMARKS_FACE_OVAL, width, height)
            context.strokeStyle = '#9ce7b0'
            context.fillStyle = '#9ce7b0'
            drawConnections(context, pose, HolisticLandmarker.POSE_CONNECTIONS, width, height)
            drawPoints(context, pose, width, height, Math.max(2, width / 240))
            context.strokeStyle = '#ffd166'
            context.fillStyle = '#ffd166'
            drawConnections(context, leftHand, HolisticLandmarker.HAND_CONNECTIONS, width, height)
            drawConnections(context, rightHand, HolisticLandmarker.HAND_CONNECTIONS, width, height)
            drawPoints(context, leftHand, width, height, Math.max(2, width / 240))
            drawPoints(context, rightHand, width, height, Math.max(2, width / 240))

            if (timestamp - lastSummaryAt >= 750) {
              lastSummaryAt = timestamp
              setDetectedPointCount((face?.length ?? 0) + (pose?.length ?? 0) +
                (leftHand?.length ?? 0) + (rightHand?.length ?? 0))
            }
          })
        } catch (inferenceError) {
          if (landmarkerRef.current !== landmarker) return
          landmarkerRef.current = null
          landmarker.close()
          setDetectionStatus('error')
          setError(`Falló el análisis de la cámara: ${inferenceError.message}`)
          return
        }
      }
      animationFrameRef.current = requestAnimationFrame(processFrame)
    }
    animationFrameRef.current = requestAnimationFrame(processFrame)
  }

  async function startDetection() {
    const initializationId = ++initializationRef.current
    setError('')
    setDetectionStatus('loading')
    setDetectedPointCount(0)
    let nextLandmarker
    try {
      const { FilesetResolver, HolisticLandmarker } = await import('@mediapipe/tasks-vision')
      const vision = await FilesetResolver.forVisionTasks(wasmPath)
      nextLandmarker = await HolisticLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        minFaceDetectionConfidence: 0.5,
        minPoseDetectionConfidence: 0.5,
        minHandLandmarksConfidence: 0.5,
      })
      if (!mounted.current || initializationId !== initializationRef.current || !streamRef.current) {
        nextLandmarker.close()
        return
      }
      landmarkerRef.current = nextLandmarker
      setDetectionStatus('active')
      startDetectionLoop(nextLandmarker, HolisticLandmarker)
    } catch (detectionError) {
      if (landmarkerRef.current === nextLandmarker) landmarkerRef.current = null
      nextLandmarker?.close()
      if (!mounted.current || initializationId !== initializationRef.current) return
      setDetectionStatus('error')
      setError(`No se pudo iniciar MediaPipe: ${detectionError.message}`)
    }
  }

  function stopCamera() {
    initializationRef.current += 1
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
    animationFrameRef.current = null
    landmarkerRef.current?.close()
    landmarkerRef.current = null
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    setStream(null)
    setVideoDimensions(null)
    setCameraStatus('idle')
    setDetectionStatus('idle')
    setDetectedPointCount(0)
  }

  const cameraActive = cameraStatus === 'active'
  const requesting = cameraStatus === 'requesting'
  const detectionActive = detectionStatus === 'active'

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

        <div className={`lsp-video-frame${cameraActive ? ' has-video' : ''}`}
          style={cameraActive && videoDimensions ? { aspectRatio: videoDimensions.width / videoDimensions.height } : undefined}>
          {cameraActive ? (
            <video ref={videoRef} autoPlay muted playsInline aria-label="Vista previa de la cámara frontal"
              onLoadedMetadata={event => setVideoDimensions({
                width: event.currentTarget.videoWidth,
                height: event.currentTarget.videoHeight,
              })} />
          ) : (
            <div className="lsp-video-placeholder">
              <Camera size={32} strokeWidth={1.6} aria-hidden="true" />
              <strong>{requesting ? 'Esperando permiso…' : 'Tu vista aparecerá aquí'}</strong>
              <span>La cámara solo se activa cuando tú lo indicas.</span>
            </div>
          )}
          {cameraActive && <canvas ref={canvasRef} className="lsp-landmark-overlay" aria-hidden="true" />}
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
        {cameraActive && !detectionActive && (
          <button type="button" className="main-button lsp-detection-button" onClick={startDetection}
            disabled={detectionStatus === 'loading'}>
            <ScanFace size={18} aria-hidden="true" />
            {detectionStatus === 'loading' ? 'Descargando modelo…' : detectionStatus === 'error' ? 'Reintentar detección' : 'Detectar puntos clave'}
          </button>
        )}
        {detectionActive && (
          <p className="lsp-detection-status" role="status">
            Detección activa · {detectedPointCount ? `${detectedPointCount} puntos visibles` : 'buscando landmarks…'}
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="lsp-privacy">El video y los puntos clave se procesan en el navegador. No se graban ni se envían; la primera detección descarga el modelo (13 MB) y recursos de MediaPipe.</p>
      </section>

      <section className="lsp-pipeline" aria-labelledby="lsp-pipeline-title">
        <div className="lsp-section-heading">
          <div>
            <span className="lsp-eyebrow">Cómo funcionará</span>
            <h2 id="lsp-pipeline-title">Del movimiento al texto</h2>
          </div>
        </div>
        <ol className="lsp-stages">
          {stages.map(({ title, description }, index) => {
            const complete = index === 0 ? cameraActive : index === 1 && detectionActive
            const stageStatus = index === 0
              ? cameraActive ? 'Activo' : 'Listo'
              : index === 1
                ? detectionActive ? 'Activo' : detectionStatus === 'loading' ? 'Cargando modelo' : 'Pendiente'
                : index === 2 ? 'Piloto offline' : 'Pendiente de integrar'
            const Icon = index === 0 ? Camera : index === 1 ? ScanFace : index === 2 ? Sparkles : CircleHelp
            return (
              <li key={title} className={complete ? 'is-complete' : ''}>
                <span className="lsp-stage-icon" aria-hidden="true">
                  {complete ? <Check size={18} /> : <Icon size={18} />}
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                  <span className={`lsp-stage-status${complete ? ' is-ready' : ''}`}>{stageStatus}</span>
                </div>
              </li>
            )
          })}
        </ol>
        <p className="lsp-next-step">Antes de conectar el piloto a la cámara, falta evaluar señas sin recortar, pausas, movimientos fuera del vocabulario y ampliar las muestras revisadas por personas usuarias de LSP.</p>
      </section>

      <section className="lsp-datasets" aria-labelledby="lsp-datasets-title">
        <div className="lsp-section-heading">
          <div>
            <span className="lsp-eyebrow">Fuentes existentes</span>
            <h2 id="lsp-datasets-title">Datasets LSP para investigar</h2>
          </div>
        </div>
        <ul className="lsp-dataset-list">
          {datasets.map(({ name, detail, fit, url, label }) => (
            <li key={name}>
              <div>
                <h3>{name}</h3>
                <p>{detail}</p>
                <p className="lsp-dataset-fit">{fit}</p>
              </div>
              <a href={url} target="_blank" rel="noreferrer">{label}</a>
            </li>
          ))}
        </ul>
        <p className="lsp-next-step">Los datasets no se descargan ni se incorporan a la app. Cada licencia y condición de acceso debe respetarse; una licencia abierta tampoco sustituye la revisión de procedencia, consentimiento y calidad lingüística.</p>
      </section>
    </div>
  )
}
