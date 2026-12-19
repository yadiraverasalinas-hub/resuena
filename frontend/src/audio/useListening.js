import { useEffect, useRef, useState } from 'react'
import { classify, demoDetection, demoSequence } from './detections.js'
import { openMicrophone } from './microphone.js'
import { openLocalTranscriber } from './localTranscription.js'

export function useListening({ onDetection, onTranscript, soundTypes }) {
  const session = useRef(null)
  const handlers = useRef(null)
  const [status, setStatus] = useState('idle')
  const [sessionMode, setSessionMode] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => () => session.current?.abort(), [])
  useEffect(() => { handlers.current = { onDetection, onTranscript, soundTypes } }, [onDetection, onTranscript, soundTypes])

  function stop() {
    session.current?.abort()
    session.current = null
    setStatus('idle')
    setSessionMode(null)
  }

  async function start(mode) {
    if (session.current) return
    const controller = new AbortController()
    const { signal } = controller
    session.current = controller
    setSessionMode(mode)
    setError('')

    function fail(message) {
      if (signal.aborted) return
      stop()
      setError(message)
    }

    if (mode === 'demo') {
      let index = 0
      const tick = () => handlers.current.onDetection(demoDetection(demoSequence[index++ % demoSequence.length]))
      const first = setTimeout(tick, 1200)
      const timer = setInterval(tick, 5000)
      signal.addEventListener('abort', () => {
        clearTimeout(first)
        clearInterval(timer)
      }, { once: true })
      setStatus('active')
      return
    }

    let busy = false
    try {
      let transcribe
      if (mode === 'transcription') {
        setStatus('loading-model')
        transcribe = await openLocalTranscriber(signal)
      }
      setStatus('requesting')
      await openMicrophone({
        signal,
        speechRecognition: mode === 'transcription',
        onError: fail,
        async onSamples(samples, sampleRate, encode) {
          if (busy || signal.aborted) {
            if (mode === 'transcription' && !signal.aborted) handlers.current.onTranscript(null)
            return
          }
          if (mode !== 'transcription') {
            let sumSquares = 0
            let peak = 0
            for (let index = 0; index < samples.length; index += 1) {
              const sample = samples[index]
              sumSquares += sample * sample
              peak = Math.max(peak, Math.abs(sample))
            }
            const rms = Math.sqrt(sumSquares / samples.length)
            if (rms < 0.008 || peak < 0.025) return
          }
          busy = true
          try {
            if (mode === 'transcription') {
              const turns = await transcribe(samples, sampleRate)
              if (!signal.aborted) handlers.current.onTranscript(turns)
            } else {
              const audio = await encode()
              signal.throwIfAborted()
              const detection = await classify(audio, signal, handlers.current.soundTypes)
              if (!signal.aborted) handlers.current.onDetection(detection)
            }
          } catch (error) {
            fail(error.message)
          } finally {
            busy = false
          }
        },
      })
      if (!signal.aborted) setStatus('active')
    } catch (error) {
      fail(error.message)
    }
  }

  return { status, sessionMode, error, clearError: () => setError(''), start, stop }
}
