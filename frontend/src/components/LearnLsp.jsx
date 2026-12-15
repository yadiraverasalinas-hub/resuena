import { ArrowUpRight, Camera, Check, ChevronRight, Hand, Play } from 'lucide-react'

export function LearnLsp({ practiced, onPracticeChange }) {
  return (
    <div className="learn-layout">
      <section className="lesson-card" aria-labelledby="lesson-title">
        <div className="lesson-visual" aria-hidden="true"><Hand size={64} strokeWidth={1.4} /></div>
        <div className="lesson-body">
          <h2 id="lesson-title">Primeros saludos</h2>
          <p>Aprende a iniciar una conversación en LSP con el video de la PUCP.</p>
          <ol>
            <li>Mira cómo se saludan las personas en el video.</li>
            <li>Vuelve a mirar una seña despacio y repítela frente a un espejo.</li>
            <li>Practica saludando a alguien que use o esté aprendiendo LSP.</li>
          </ol>
          <div className="lesson-actions">
            <a className="main-button" href="https://www.youtube.com/watch?v=4Pmnh4tRwuk" target="_blank" rel="noreferrer">
              <Play size={17} aria-hidden="true" /> Ver video de la PUCP <ArrowUpRight size={16} aria-hidden="true" />
            </a>
            <button className="secondary-button" type="button" aria-pressed={practiced} onClick={() => onPracticeChange(!practiced)}>
              <Check size={17} aria-hidden="true" /> Lección practicada
            </button>
          </div>
        </div>
      </section>
      <a className="feature-link" href="#practica-lsp">
        <span className="tool-icon tool-icon-transcribe"><Camera size={23} aria-hidden="true" /></span>
        <span><strong>Cámara experimental</strong><small>Prueba el reconocimiento de siete señas aisladas. Puede equivocarse.</small></span>
        <ChevronRight size={20} aria-hidden="true" />
      </a>
    </div>
  )
}
