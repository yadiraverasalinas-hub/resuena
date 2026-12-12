import { useState } from 'react'
import catalog from '../../../shared/sound-types.json'
import { Detection } from './Detection.jsx'

const day = 24 * 60 * 60 * 1000
const periods = [['day', 'Últimas 24 horas', day], ['week', 'Últimos 7 días', day * 7], ['all', 'Todo el historial', Infinity]]

export function History({ history }) {
  const [period, setPeriod] = useState('all')
  const [source, setSource] = useState('all')
  const threshold = Date.now() - periods.find(([key]) => key === period)[2]
  const entries = history.filter(item => Date.parse(item.detectedAt) >= threshold && (source === 'all' || item.source === source))
  const totals = Object.entries(catalog).map(([type, sound]) =>
    [type, sound.label, entries.filter(item => item.type === type).length]).filter(([, , count]) => count)

  return (
    <>
      <div className="history-filters">
        <div>
          <label htmlFor="history-period">Periodo</label>
          <select id="history-period" value={period} onChange={event => setPeriod(event.target.value)}>
            {periods.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="history-source">Origen</label>
          <select id="history-source" value={source} onChange={event => setSource(event.target.value)}>
            <option value="all">Todos</option><option value="gemini">Micrófono</option><option value="demo">Simuladas</option>
          </select>
        </div>
      </div>
      <p className="settings-description">Se conservan hasta 100 detecciones en este navegador. La duración es una estimación del sonido dentro del fragmento.</p>
      <section className="history-summary" aria-labelledby="summary-title">
        <h2 id="summary-title">Resumen del periodo</h2>
        <p role="status">{entries.length} {entries.length === 1 ? 'detección' : 'detecciones'}</p>
        {totals.length > 0 && <ul>{totals.map(([type, label, count]) => <li key={type}>{label} <strong>{count}</strong></li>)}</ul>}
      </section>
      {entries.length > 0 ? (
        <ol className="history-list" aria-label="Detecciones de la más reciente a la más antigua">
          {entries.map(detection => <li key={detection.id}><Detection detection={detection} /></li>)}
        </ol>
      ) : <p className="history-empty">No hay alertas en este periodo para el origen seleccionado.</p>}
    </>
  )
}
