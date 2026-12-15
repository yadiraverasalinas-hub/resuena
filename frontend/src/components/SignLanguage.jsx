import { Camera, CameraOff, Check, CircleHelp, RefreshCw, ScanFace, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { extractModelFeatures, extractSignFrame, loadSignModel, predictSign } from '../lsp/model.js'

const wasmPath = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm'
const modelPath = 'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task'
const signModelPath = `${import.meta.env.BASE_URL}models/lsp-pilot.json`
const inferenceInterval = 100
const predictionInterval = 500
const stablePredictionCount = 3
const spanishGlosses = { bien: 'Bien', cómo: 'Cómo', no: 'No', sí: 'Sí', tú: 'Tú', ver: 'Ver', yo: 'Yo' }

const stages = [
  { title: 'Cámara o video local', description: 'Elige la fuente que quieres analizar.' },
  { title: 'Detección corporal y facial', description: 'Manos, rostro, articulaciones y orientación con MediaPipe Holistic.' },
  { title: 'Reconocimiento de seña aislada', description: 'Prueba experimental con un vocabulario de siete glosas.' },
  { title: 'Texto en español', description: 'Muestra la palabra asociada a la glosa; no genera frases continuas.' },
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

function formatCameraLabel(device, index) {
  return device.label || `Cámara disponible ${index + 1} (nombre oculto por el navegador)`
}

function seekVideo(video, time) {
  if (!video.seeking && Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2) {
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timeout)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
      if (error) reject(error)
      else resolve()
    }
    const onSeeked = () => finish()
    const onError = () => finish(new Error('El navegador no pudo leer el video.'))
    const timeout = setTimeout(() => finish(new Error('No se pudo leer un fotograma a tiempo.')), 5000)
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('error', onError)
    video.currentTime = time
  })
}

export function SignLanguage() {
  const [cameraStatus, setCameraStatus] = useState('idle')
  const [detectionStatus, setDetectionStatus] = useState('idle')
  const [recognitionStatus, setRecognitionStatus] = useState('idle')
  const [detectedPointCount, setDetectedPointCount] = useState(0)
  const [prediction, setPrediction] = useState(null)
  const [error, setError] = useState('')
  const [stream, setStream] = useState(null)
  const [videoFile, setVideoFile] = useState(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [clipReady, setClipReady] = useState(false)
  const [videoDimensions, setVideoDimensions] = useState(null)
  const [cameraDevices, setCameraDevices] = useState([])
  const [selectedCameraId, setSelectedCameraId] = useState('')
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const signModelRef = useRef(null)
  const recognitionEnabledRef = useRef(false)
  const recognitionRequestRef = useRef(0)
  const signFramesRef = useRef([])
  const candidateRef = useRef({ gloss: null, count: 0 })
  const lastPredictionAtRef = useRef(0)
  const fileTimestampRef = useRef(0)
  const animationFrameRef = useRef(null)
  const initializationRef = useRef(0)
  const mounted = useRef(false)

  async function refreshCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setCameraDevices([])
      setError('Este navegador no permite consultar las cámaras disponibles.')
      return
    }
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices())
        .filter(device => device.kind === 'videoinput')
      if (!mounted.current) return
      setCameraDevices(devices)
      setSelectedCameraId(current => devices.some(device => device.deviceId === current)
        ? current : '')
    } catch (cameraError) {
      if (!mounted.current) return
      setError(`No se pudieron consultar las cámaras: ${cameraError.message}`)
    }
  }

  useEffect(() => {
    mounted.current = true
    void refreshCameras()
    navigator.mediaDevices?.addEventListener('devicechange', refreshCameras)
    return () => {
      mounted.current = false
      navigator.mediaDevices?.removeEventListener('devicechange', refreshCameras)
      initializationRef.current += 1
      recognitionRequestRef.current += 1
      recognitionEnabledRef.current = false
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
      landmarkerRef.current?.close()
      streamRef.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (video) video.srcObject = stream
    return () => {
      if (video) video.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    if (!videoFile) return
    const url = URL.createObjectURL(videoFile)
    setVideoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [videoFile])

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite usar la cámara aquí. Abre Resuena con HTTPS o en localhost.')
      return
    }
    if (!selectedCameraId) {
      setError('Elige una cámara de esta lista para evitar que el navegador seleccione otra fuente.')
      return
    }

    setError('')
    setCameraStatus('requesting')
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: selectedCameraId },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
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
      void refreshCameras()
    } catch (cameraError) {
      if (!mounted.current) return
      setCameraStatus('idle')
      setError(cameraError.name === 'NotAllowedError'
        ? 'No se concedió permiso para la cámara. Puedes habilitarlo en los ajustes del navegador e intentarlo de nuevo.'
        : cameraError.name === 'NotFoundError'
          ? 'La cámara seleccionada ya no está disponible. Actualiza la lista y elige otra.'
          : cameraError.name === 'OverconstrainedError'
            ? 'El navegador ya no reconoce la cámara seleccionada. Actualiza la lista y vuelve a elegirla.'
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

            const signModel = signModelRef.current
            if (recognitionEnabledRef.current && signModel) {
              const signFrames = signFramesRef.current
              signFrames.push(extractSignFrame(result, signModel.preprocessing.pose_indices))
              if (signFrames.length > signModel.preprocessing.frames) signFrames.shift()

              if (signFrames.length === signModel.preprocessing.frames &&
                  timestamp - lastPredictionAtRef.current >= predictionInterval) {
                lastPredictionAtRef.current = timestamp
                const features = extractModelFeatures(signFrames, signModel.preprocessing)
                const classIndex = predictSign(features, signModel)
                const gloss = classIndex === null ? null : signModel.glosses[classIndex]
                if (!gloss) {
                  candidateRef.current = { gloss: null, count: 0 }
                  setPrediction(null)
                } else {
                  const candidate = candidateRef.current
                  candidateRef.current = candidate.gloss === gloss
                    ? { gloss, count: candidate.count + 1 }
                    : { gloss, count: 1 }
                  if (candidate.gloss !== gloss) setPrediction(null)
                  if (candidateRef.current.count >= stablePredictionCount) {
                    setPrediction(current => current?.gloss === gloss
                      ? current : { gloss, translation: spanishGlosses[gloss] ?? gloss })
                  }
                }
              }
            }
          })
        } catch (inferenceError) {
          if (landmarkerRef.current !== landmarker) return
          landmarkerRef.current = null
          landmarker.close()
          recognitionEnabledRef.current = false
          signModelRef.current = null
          setDetectionStatus('error')
          setRecognitionStatus('error')
          setPrediction(null)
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
      if (!mounted.current || initializationId !== initializationRef.current ||
          (!streamRef.current && !videoFile)) {
        nextLandmarker.close()
        return
      }
      landmarkerRef.current = nextLandmarker
      setDetectionStatus('active')
      if (!videoFile) startDetectionLoop(nextLandmarker, HolisticLandmarker)
    } catch (detectionError) {
      if (landmarkerRef.current === nextLandmarker) landmarkerRef.current = null
      nextLandmarker?.close()
      if (!mounted.current || initializationId !== initializationRef.current) return
      setDetectionStatus('error')
      setError(`No se pudo iniciar MediaPipe: ${detectionError.message}`)
    }
  }

  async function startRecognition() {
    const requestId = ++recognitionRequestRef.current
    setError('')
    setRecognitionStatus('loading')
    setPrediction(null)
    try {
      const response = await fetch(signModelPath)
      if (!response.ok) throw new Error(`El servidor respondió ${response.status}.`)
      const model = loadSignModel(await response.json())
      if (!mounted.current || requestId !== recognitionRequestRef.current ||
          (!streamRef.current && !videoFile) || !landmarkerRef.current) return
      if (videoFile) {
        const video = videoRef.current
        const landmarker = landmarkerRef.current
        const frames = []
        const frameCount = model.preprocessing.frames
        const duration = video.duration
        video.pause()
        for (let index = 0; index < frameCount; index += 1) {
          await seekVideo(video, (index + 0.5) * duration / frameCount)
          if (requestId !== recognitionRequestRef.current) return
          fileTimestampRef.current = Math.max(performance.now(), fileTimestampRef.current + 1)
          landmarker.detectForVideo(video, fileTimestampRef.current, result => {
            frames.push(extractSignFrame(result, model.preprocessing.pose_indices))
          })
        }
        const classIndex = predictSign(extractModelFeatures(frames, model.preprocessing), model)
        const gloss = classIndex === null ? null : model.glosses[classIndex]
        setPrediction(gloss ? { gloss, translation: spanishGlosses[gloss] ?? gloss } : null)
        setRecognitionStatus('active')
        return
      }
      signModelRef.current = model
      signFramesRef.current = []
      candidateRef.current = { gloss: null, count: 0 }
      lastPredictionAtRef.current = 0
      recognitionEnabledRef.current = true
      setRecognitionStatus('active')
    } catch (recognitionError) {
      if (!mounted.current || requestId !== recognitionRequestRef.current) return
      setRecognitionStatus('error')
      setError(`No se pudo iniciar el reconocimiento experimental: ${recognitionError.message}`)
    }
  }

  function stopRecognition() {
    recognitionRequestRef.current += 1
    recognitionEnabledRef.current = false
    signModelRef.current = null
    signFramesRef.current = []
    candidateRef.current = { gloss: null, count: 0 }
    lastPredictionAtRef.current = 0
    setRecognitionStatus('idle')
    setPrediction(null)
  }

  function stopCamera() {
    initializationRef.current += 1
    recognitionRequestRef.current += 1
    recognitionEnabledRef.current = false
    signModelRef.current = null
    signFramesRef.current = []
    candidateRef.current = { gloss: null, count: 0 }
    lastPredictionAtRef.current = 0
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
    setRecognitionStatus('idle')
    setDetectedPointCount(0)
    setPrediction(null)
  }

  function selectVideo(file) {
    stopCamera()
    setVideoFile(file)
    setVideoUrl('')
    setClipReady(false)
    setError('')
  }

  const cameraActive = cameraStatus === 'active'
  const sourceActive = cameraActive || Boolean(videoFile)
  const requesting = cameraStatus === 'requesting'
  const detectionActive = detectionStatus === 'active'

  return (
    <div className="lsp-layout">
      <section className="lsp-camera-card" aria-labelledby="lsp-camera-title">
        <div className="lsp-section-heading">
          <div>
            <h2 id="lsp-camera-title">Prueba el reconocimiento de señas</h2>
          </div>
          <span className={`lsp-camera-state${cameraActive ? ' is-active' : ''}`} role="status">
            <span aria-hidden="true" />
            {videoFile ? 'Video local' : requesting ? 'Solicitando permiso' : cameraActive ? 'Cámara activa' : 'Cámara apagada'}
          </span>
        </div>

        {!videoFile && <div className="lsp-camera-picker">
          <label htmlFor="lsp-camera-select">Cámara de este dispositivo</label>
          <select id="lsp-camera-select" value={selectedCameraId}
            onChange={event => setSelectedCameraId(event.target.value)}
            disabled={cameraActive || requesting || cameraDevices.length === 0}>
            <option value="">Elige una cámara…</option>
            {cameraDevices.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {formatCameraLabel(device, index)}
              </option>
            ))}
          </select>
          <button type="button" className="secondary-button lsp-refresh-cameras" onClick={refreshCameras}
            disabled={requesting || cameraActive}>
            <RefreshCw size={16} aria-hidden="true" />
            Actualizar cámaras
          </button>
          <p>Selecciona la cámara integrada de tu laptop. Si el navegador oculta los nombres, prueba una opción y revisa la vista previa antes de iniciar la detección.</p>
        </div>}

        <div className={`lsp-video-frame${sourceActive ? ' has-video' : ''}${cameraActive ? ' is-mirrored' : ''}`}
          style={sourceActive && videoDimensions ? { aspectRatio: videoDimensions.width / videoDimensions.height } : undefined}>
          {videoFile ? (
            <video key={videoUrl} ref={videoRef} src={videoUrl || undefined}
              controls={recognitionStatus !== 'loading'} muted playsInline
              aria-label="Vista previa del video seleccionado"
              onLoadedMetadata={event => {
                const video = event.currentTarget
                if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) {
                  setError('Elige un archivo con una pista de video que se pueda reproducir.')
                  return
                }
                setVideoDimensions({ width: video.videoWidth, height: video.videoHeight })
                setClipReady(true)
              }}
              onError={() => {
                setClipReady(false)
                setError('Este navegador no pudo reproducir el archivo de video.')
              }} />
          ) : cameraActive ? (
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
          {videoFile ? (
            <button type="button" className="secondary-button" onClick={() => selectVideo(null)}>
              Quitar video
            </button>
          ) : !cameraActive ? (
            <button type="button" className="main-button" onClick={startCamera}
              disabled={requesting || !selectedCameraId}>
              <Camera size={18} aria-hidden="true" />
              {requesting ? 'Solicitando permiso…' : 'Activar cámara elegida'}
            </button>
          ) : (
            <button type="button" className="secondary-button" onClick={stopCamera}>
              <CameraOff size={18} aria-hidden="true" />
              Detener cámara
            </button>
          )}
        </div>
        <div className="lsp-camera-picker">
          <label htmlFor="lsp-video-file">Abrir video del dispositivo</label>
          <input id="lsp-video-file" type="file" accept="video/*,.mp4,.webm,.mov" disabled={requesting}
            onChange={event => {
              const file = event.currentTarget.files[0]
              if (file) selectVideo(file)
              event.currentTarget.value = ''
            }} />
          <p>Para analizar un archivo, elige un clip corto con una sola seña.</p>
        </div>
        {(cameraActive || clipReady) && !detectionActive && (
          <button type="button" className="main-button lsp-detection-button" onClick={startDetection}
            disabled={detectionStatus === 'loading'}>
            <ScanFace size={18} aria-hidden="true" />
            {detectionStatus === 'loading' ? 'Descargando modelo…' : detectionStatus === 'error' ? 'Reintentar detección'
              : videoFile ? 'Preparar análisis del video' : 'Detectar puntos clave'}
          </button>
        )}
        {detectionActive && cameraActive && (
          <p className="lsp-detection-status" role="status">
            Detección activa · {detectedPointCount ? `${detectedPointCount} puntos visibles` : 'buscando landmarks…'}
          </p>
        )}
        {detectionActive && recognitionStatus !== 'active' && (
          <button type="button" className="main-button lsp-detection-button" onClick={startRecognition}
            disabled={recognitionStatus === 'loading'}>
            <Sparkles size={18} aria-hidden="true" />
            {recognitionStatus === 'loading' ? 'Cargando modelo LSP…'
              : recognitionStatus === 'error' ? 'Reintentar reconocimiento experimental'
                : videoFile ? 'Analizar video' : 'Probar reconocimiento experimental'}
          </button>
        )}
        {recognitionStatus === 'active' && (
          <>
            <button type="button" className="secondary-button lsp-stop-recognition" onClick={stopRecognition}>
              {videoFile ? 'Borrar resultado' : 'Detener prueba de reconocimiento'}
            </button>
            <section className="lsp-prediction" aria-live="polite" aria-label="Resultado experimental">
              <span>Resultado experimental · glosa estimada</span>
              <strong>{prediction?.translation ?? 'Sin resultado claro'}</strong>
              {prediction && <p>Glosa: {prediction.gloss}</p>}
            </section>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="lsp-privacy">El video y los puntos clave se procesan en el navegador. No se graban ni se envían; la primera detección descarga el modelo (13 MB) y recursos de MediaPipe.</p>
        <p className="lsp-model-warning">La prueba puede omitir una seña o confundirla con otra. Vocabulario: bien, cómo, no, sí, tú, ver y yo.</p>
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
            const complete = index === 0 ? sourceActive : index === 1
              ? detectionActive : index === 2 && recognitionStatus === 'active'
            const stageStatus = index === 0
              ? sourceActive ? 'Activo' : 'Listo'
              : index === 1
                ? detectionActive ? 'Activo' : detectionStatus === 'loading' ? 'Cargando modelo' : 'Pendiente'
                : index === 2
                  ? recognitionStatus === 'active' ? 'Prueba activa'
                    : recognitionStatus === 'loading' ? 'Cargando modelo LSP'
                      : 'Piloto experimental'
                  : 'Pendiente de integrar'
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
        <p className="lsp-next-step">Siguiente paso: evaluar esta prueba con señas sin recortar, pausas, movimientos fuera del vocabulario y nuevas muestras revisadas por personas usuarias de LSP.</p>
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
