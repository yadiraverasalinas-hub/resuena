import catalog from '../../../shared/sound-types.json'
import { soundIcons } from './Detection.jsx'

const options = [
  ['visual', 'Mostrar alertas en Sonidos', 'Muestra la detección más reciente mientras escuchas.'],
  ['persistent', 'Mantener alertas hasta revisarlas', 'Deja pendientes las alertas normales, altas y críticas.'],
  ['fullscreen', 'Aviso a pantalla completa', 'Las alertas pendientes ocupan toda la ventana.'],
  ['vibrate', 'Vibración', 'Para alertas reales críticas o altas, en dispositivos compatibles.'],
]

export const profiles = {
  todos: { label: 'Todos los sonidos', categories: Object.keys(catalog) },
  esenciales: { label: 'Solo esenciales', categories: Object.keys(catalog).filter(type => ['critical', 'high'].includes(catalog[type].priority)) },
}

export function Preferences({ preferences, onChange }) {
  const { categories } = preferences
  function toggleCategory(event) {
    const { value, checked } = event.target
    onChange('categories', checked ? [...categories, value] : categories.filter(type => type !== value))
  }

  return (
    <div className="settings-layout">
      <fieldset className="setting-group">
        <legend>Sonidos que generan alertas</legend>
        <div className="profile-actions">
          {Object.entries(profiles).map(([id, profile]) => (
            <button className="secondary-button" key={id} type="button" onClick={() => onChange('categories', profile.categories)}>
              {profile.label}
            </button>
          ))}
        </div>
        {Object.entries(catalog).map(([type, sound]) => {
          const Icon = soundIcons[type]
          return (
            <label className="setting-row" key={type}>
              <Icon size={18} aria-hidden="true" />
              <span>{sound.label}</span>
              <input type="checkbox" value={type} checked={categories.includes(type)} onChange={toggleCategory} />
            </label>
          )
        })}
        {!categories.length && <p className="settings-description" role="status">Selecciona al menos un sonido para iniciar la escucha.</p>}
      </fieldset>
      <fieldset className="setting-group">
        <legend>Cómo recibir avisos</legend>
        {options.map(([key, title, detail]) => (
          <label className="setting-row" key={key}>
            <span><strong>{title}</strong><small>{detail}</small></span>
            <input type="checkbox" checked={preferences[key]} onChange={event => onChange(key, event.target.checked)} />
          </label>
        ))}
      </fieldset>
    </div>
  )
}
