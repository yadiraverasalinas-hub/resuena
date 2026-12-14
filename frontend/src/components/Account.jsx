import { useEffect, useState } from 'react'
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { auth, firestore } from '../firebase.js'

const messages = {
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Prueba iniciar sesión.',
  'auth/invalid-credential': 'Revisa el correo y la contraseña.',
  'auth/invalid-email': 'Escribe un correo válido.',
  'auth/operation-not-allowed': 'Activa Correo electrónico/contraseña en Firebase Authentication.',
  'auth/weak-password': 'Usa una contraseña que cumpla los requisitos de Firebase.',
  'auth/network-request-failed': 'No se pudo conectar con Firebase. Intenta de nuevo.',
  'auth/too-many-requests': 'Hubo demasiados intentos. Espera un momento y vuelve a probar.',
}

export function Account({ user, onSignOut }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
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
    const authenticate = register ? createUserWithEmailAndPassword : signInWithEmailAndPassword
    setBusy(true)
    setError('')
    try {
      await authenticate(auth, fields.get('email').trim(), fields.get('password'))
    } catch (failure) {
      setError(messages[failure.code] ?? 'No se pudo completar la solicitud. Intenta de nuevo.')
      setBusy(false)
    }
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
          <div className="session-strip">
            <span>{user.email}</span>
            <button type="button" className="secondary-button" disabled={busy} onClick={logout}>Cerrar sesión</button>
          </div>
          {user.email && <p role="status">{profile === 'saved' ? 'Perfil guardado en Firestore.' : profile === 'saving' ? 'Guardando perfil…' : 'La sesión está activa. No se pudo guardar el perfil en Firestore.'}</p>}
          {profile === 'error' && <button type="button" className="secondary-button" onClick={() => {
            setProfile('saving')
            setRetry(count => count + 1)
          }}>Reintentar guardado</button>}
        </>
      ) : (
        <form className="account-form" onSubmit={submit}>
          <label>Correo electrónico<input type="email" name="email" autoComplete="email" required /></label>
          <label>Contraseña<input key={String(register)} type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 6 : undefined} required /></label>
          <button className="secondary-button" disabled={busy}>{register ? 'Crear cuenta' : 'Iniciar sesión'}</button>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => {
            setRegister(value => !value)
            setError('')
          }}>{register ? 'Ya tengo cuenta' : 'Quiero registrarme'}</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
