const modelSampleRate = 16000

export async function openLocalTranscriber(signal) {
  signal.throwIfAborted()
  const worker = new Worker(new URL('./transcription.worker.js', import.meta.url), { type: 'module' })
  signal.addEventListener('abort', () => worker.terminate(), { once: true })

  function request(message, transfer, errorMessage) {
    signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      function finish(error, data) {
        signal.removeEventListener('abort', abort)
        worker.onmessage = null
        worker.onerror = null
        if (error) reject(error)
        else resolve(data)
      }
      function abort() {
        finish(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      worker.onmessage = ({ data }) => {
        finish(data.type === 'error' ? new Error(errorMessage) : null, data)
      }
      worker.onerror = () => finish(new Error(errorMessage))
      try {
        worker.postMessage(message, transfer)
      } catch {
        finish(new Error(errorMessage))
      }
    })
  }

  await request({ type: 'load' }, [], 'No se pudo preparar Whisper. Revisa tu conexión e intenta de nuevo.')

  return async (samples, sampleRate) => {
    if (sampleRate !== modelSampleRate) {
      const output = new OfflineAudioContext(1, Math.round(samples.length * modelSampleRate / sampleRate), modelSampleRate)
      const input = output.createBuffer(1, samples.length, sampleRate)
      input.copyToChannel(samples, 0)
      const source = output.createBufferSource()
      source.buffer = input
      source.connect(output.destination)
      source.start()
      samples = (await output.startRendering()).getChannelData(0).slice()
    }
    const { text } = await request({ type: 'transcribe', samples }, [samples.buffer], 'No se pudo transcribir el audio en este dispositivo.')
    return text ? [{ speaker: 0, text }] : []
  }
}
