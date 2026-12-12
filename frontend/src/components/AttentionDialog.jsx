import { useEffect, useRef } from 'react'
import { Detection } from './Detection.jsx'

export function AttentionDialog({ detection, onDismiss, onMinimize }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog className="attention-dialog" ref={dialog} aria-labelledby="attention-title"
      onCancel={event => { event.preventDefault(); onMinimize() }}>
      <div className="attention-content">
        <h2 id="attention-title">Alerta pendiente</h2>
        <Detection detection={detection} featured />
        <div className="attention-actions">
          <button type="button" className="main-button" autoFocus onClick={onDismiss}>Entendido</button>
          <button type="button" className="secondary-button" onClick={onMinimize}>Minimizar</button>
        </div>
      </div>
    </dialog>
  )
}
