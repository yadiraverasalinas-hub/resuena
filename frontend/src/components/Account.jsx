import { useEffect, useState } from 'react'
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { Eye, EyeOff } from 'lucide-react'
import { auth, firestore } from '../firebase.js'

const messages = {
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Prueba iniciar sesión.',
  'auth/invalid-credential': 'Revisa el correo y la contraseña.',
  'auth/invalid-email': 'Escribe un correo válido.',
  'auth/user-not-found': 'No encontramos una cuenta con ese correo.',
  'auth/operation-not-allowed': 'Activa Correo electrónico/contraseña en Firebase Authentication.',
  'auth/weak-password': 'Usa una contraseña que cumpla los requisitos de Firebase.',
  'auth/network-request-failed': 'No se pudo conectar con Firebase. Intenta de nuevo.',
  'auth/too-many-requests': 'Hubo demasiados intentos. Espera un momento y vuelve a probar.',
}

export function Account({ user, onSignOut }) {
  const [mode, setMode] = useState('signin')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [profile, setProfile] = useState('saving')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!user?.email) return
    let active = true
    const ref = doc(firestore, 'usuarios', user.uid)
    runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(ref)
      if (!snapshot.exists()) {
        transaction.set(ref, { email: user.email, createdAt: serverTimestamp() })
      }
    }).then(() => {
      if (active) setProfile('saved')
    }, () => {
      if (active) setProfile('error')
    })
    return () => { active = false }
  }, [user, retry])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email)
        setNotice('Te enviamos un enlace para restablecer tu contraseña. Revisa tu correo.')
      } else {
        const authenticate = mode === 'register' ? createUserWithEmailAndPassword : signInWithEmailAndPassword
        await authenticate(auth, email, fields.get('password'))
      }
    } catch (failure) {
      setError(messages[failure.code] ?? 'No se pudo completar la solicitud. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setShowPassword(false)
    setError('')
    setNotice('')
  }

  async function logout() {
    setBusy(true)
    setError('')
    try {
      onSignOut()
      await signOut(auth)
    } catch {
      setError('No se pudo cerrar sesión. Intenta de nuevo.')
      setBusy(false)
    }
  }

  return (
    <section className="account-panel" aria-label="Cuenta de Resuena">
      {user ? (
        <>
          <div className="account-user">
            <div className="account-avatar" aria-hidden="true">{user.email?.slice(0, 1).toUpperCase() ?? 'R'}</div>
            <div className="account-user-copy">
              <strong>Sesión iniciada</strong>
              <span>{user.email}</span>
            </div>
            <button type="button" className="secondary-button" disabled={busy} onClick={logout}>Cerrar sesión</button>
          </div>
          {user.email && <p className="account-profile-status" role="status">{profile === 'saved' ? 'Perfil guardado en Firestore.' : profile === 'saving' ? 'Guardando perfil…' : 'La sesión está activa. No se pudo guardar el perfil en Firestore.'}</p>}
          {profile === 'error' && <button type="button" className="secondary-button" onClick={() => {
            setProfile('saving')
            setRetry(count => count + 1)
          }}>Reintentar guardado</button>}
        </>
      ) : (
        <>
          <div className="account-heading">
            <span className="account-eyebrow">Tu espacio personal</span>
            <h2>{mode === 'register' ? 'Crea tu cuenta' : mode === 'reset' ? 'Recupera tu acceso' : 'Inicia sesión'}</h2>
            <p>{mode === 'register'
              ? 'Guarda tu historial y úsalo en tus dispositivos.'
              : mode === 'reset'
                ? 'Te enviaremos un enlace para crear una contraseña nueva.'
                : 'Accede a tu historial y escucha desde tu celular.'}</p>
          </div>
          <form className="account-form" onSubmit={submit}>
            <label htmlFor="account-email">Correo electrónico</label>
            <input id="account-email" type="email" name="email" autoComplete="email" placeholder="tu@correo.com" required />
            {mode !== 'reset' && (
              <>
                <label htmlFor="account-password">Contraseña</label>
                <div className="password-field">
                  <input id="account-password" key={mode} type={showPassword ? 'text' : 'password'} name="password"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    minLength={mode === 'register' ? 6 : undefined} placeholder={mode === 'register' ? 'Al menos 6 caracteres' : 'Tu contraseña'} required />
                  <button type="button" className="password-visibility" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
                    {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                  </button>
                </div>
                {mode === 'signin' && <button type="button" className="account-text-button forgot-password"
                  disabled={busy} onClick={() => changeMode('reset')}>¿Olvidaste tu contraseña?</button>}
              </>
            )}
            <button className="main-button account-submit" disabled={busy} aria-busy={busy}>
              {busy ? 'Un momento…' : mode === 'register' ? 'Crear cuenta' : mode === 'reset' ? 'Enviar enlace' : 'Iniciar sesión'}
            </button>
            <p className="account-switch">
              {mode === 'reset'
                ? <>¿Ya la recuerdas? <button type="button" className="account-text-button" disabled={busy} onClick={() => changeMode('signin')}>Volver a iniciar sesión</button></>
                : mode === 'register'
                  ? <>¿Ya tienes cuenta? <button type="button" className="account-text-button" disabled={busy} onClick={() => changeMode('signin')}>Inicia sesión</button></>
                  : <>¿Primera vez aquí? <button type="button" className="account-text-button" disabled={busy} onClick={() => changeMode('register')}>Crear cuenta</button></>}
            </p>
          </form>
        </>
      )}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
