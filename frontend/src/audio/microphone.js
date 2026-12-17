async function toWavBase64(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const encoder = new TextEncoder()

  bytes.set(encoder.encode('RIFF'), 0)
  view.setUint32(4, buffer.byteLength - 8, true)
  bytes.set(encoder.encode('WAVEfmt '), 8)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  bytes.set(encoder.encode('data'), 36)
  view.setUint32(40, samples.length * 2, true)

  samples.forEach((sample, index) => {
    const clamped = Math.min(1, Math.max(-1, sample))
    view.setInt16(44 + index * 2, clamped * (clamped < 0 ? 32768 : 32767), true)
  })

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([buffer], { type: 'audio/wav' }))
  })
  return dataUrl.split(',')[1]
}

export async function openMicrophone({ signal, onSamples, onError, speechRecognition = false }) {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioWorkletNode) {
    throw new Error('El micrófono requiere un navegador compatible y una conexión HTTPS o localhost.')
  }

  let stream, context, source, capture
  function close() {
    if (capture) {
      capture.port.onmessage = null
      capture.onprocessorerror = null
      capture.port.close()
      capture.disconnect()
    }
    source?.disconnect()
    stream?.getTracks().forEach(track => {
      track.onended = null
      track.stop()
    })
    if (context && context.state !== 'closed') void context.close().catch(() => {})
  }

  signal.addEventListener('abort', close, { once: true })
  try {
    signal.throwIfAborted()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: speechRecognition,
        noiseSuppression: speechRecognition,
        autoGainControl: speechRecognition,
      },
    })
    signal.throwIfAborted()

    context = new AudioContext()
    await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio-capture.js`)
    signal.throwIfAborted()
    source = context.createMediaStreamSource(stream)
    capture = new AudioWorkletNode(context, 'audio-capture', {
      processorOptions: { chunkSeconds: speechRecognition ? 5 : 3 },
    })
    capture.port.onmessage = ({ data }) => onSamples(data, context.sampleRate, () => toWavBase64(data, context.sampleRate))
    capture.onprocessorerror = () => onError('Se interrumpió la captura de audio.')
    stream.getAudioTracks().forEach(track => {
      track.onended = () => onError('El micrófono se desconectó o perdió el permiso.')
    })
    source.connect(capture).connect(context.destination)
    await context.resume()
    signal.throwIfAborted()
  } catch (error) {
    signal.removeEventListener('abort', close)
    close()
    if (error.name === 'NotAllowedError') throw new Error('Permiso denegado. Habilita el micrófono en la configuración del navegador.')
    if (error.name === 'NotFoundError') throw new Error('No encontramos un micrófono disponible.')
    if (error.name === 'NotReadableError') throw new Error('El micrófono no está disponible o está ocupado por otra aplicación.')
    throw error
  }
}
