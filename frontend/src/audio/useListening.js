import { useEffect, useRef, useState } from 'react'
import { classify, demoDetection, demoSequence } from './detections.js'
import { openMicrophone } from './microphone.js'

export function useListening(onDetection) {
  const session = useRef(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  useEffect(() => () => session.current?.abort(), [])

  function stop() {
    session.current?.abort()
    session.current = null
    setStatus('idle')
  }

  async function start(mode) {
    if (session.current) return
    const controller = new AbortController()
    const { signal } = controller
    session.current = controller
    setError('')

    function fail(message) {
      if (signal.aborted) return
      stop()
      setError(message)
    }

    if (mode === 'demo') {
      let index = 0
      const tick = () => onDetection(demoDetection(demoSequence[index++ % demoSequence.length]))
      const first = setTimeout(tick, 1200)
      const timer = setInterval(tick, 5000)
      signal.addEventListener('abort', () => {
        clearTimeout(first)
        clearInterval(timer)
      }, { once: true })
      setStatus('active')
      return
    }

    setStatus('requesting')
    let busy = false
    try {
      await openMicrophone({
        signal,
        onError: fail,
        async onSamples(encode) {
          if (busy || signal.aborted) return
          busy = true
          try {
            const audio = await encode()
            signal.throwIfAborted()
            const detection = await classify(audio, signal)
            if (!signal.aborted) onDetection(detection)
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

  return { status, error, clearError: () => setError(''), start, stop }
}
