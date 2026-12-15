import { env, pipeline } from '@huggingface/transformers'

// Un solo hilo de WASM funciona también sin aislamiento entre orígenes en Pages.
env.backends.onnx.wasm.numThreads = 1

let transcriber
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      transcriber = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        device: 'wasm',
        dtype: 'q8',
      })
      self.postMessage({ type: 'ready' })
      return
    }
    const result = await transcriber(data.samples, { language: 'spanish', task: 'transcribe' })
    self.postMessage({ type: 'text', text: result.text.trim() })
  } catch {
    self.postMessage({ type: 'error' })
  }
}
