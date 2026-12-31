import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Check, Eye, EyeOff, MailCheck } from 'lucide-react'
import {
  api,
  local,
  privacy,
  refreshInviteAccount,
  sendInviteVerification,
  setupAuthenticator,
  startInvitedAccount,
  verify,
} from './lib/api'
import logo from './assets/imagotipo.png'
import './team.css'
import './join.css'

const token = location.hash.slice(1)
type Step = 'loading' | 'invalid' | 'form' | 'email' | 'authenticator' | 'done'
type Profile = { email: string; name: string; phone: string }
function message(error: unknown) {
  const code = (error as { code?: string }).code
  if (code === 'auth/too-many-requests') return 'Espera unos minutos antes de volver a intentarlo.'
  if (code === 'auth/invalid-verification-code') return 'El código ya no es válido. Prueba el siguiente.'
  return error instanceof Error && !/firebase|internal/i.test(error.message)
    ? error.message.replace(/\s*\[\d{3}\]$/, '')
    : 'No pudimos completar el paso. Revisa tu conexión e intenta de nuevo.'
}
export function Join() {
  const [state, change] = useState<Step>('loading'),
    [busy, wait] = useState(false),
    [status, notify] = useState(''),
    [show, reveal] = useState(false)
  const [person, setPerson] = useState<Profile | null>(null),
    [secret, setSecret] = useState('')
  useEffect(() => {
    document.title = 'Invitación · Viva Casa'
    api('inspectInvitation', { token })
      .then(() => change('form'))
      .catch((e) => {
        notify(message(e))
        change('invalid')
      })
  }, [])
  async function run(work: () => Promise<void>) {
    if (busy) return
    wait(true)
    notify('')
    try {
      await work()
    } catch (e) {
      notify(message(e))
      if (
        (e as { code?: string }).code === 'functions/failed-precondition' &&
        message(e).includes('enlace')
      )
        change('invalid')
    } finally {
      wait(false)
    }
  }
  async function finish(p: Profile) {
    await refreshInviteAccount(token)
    await api('acceptInvitation', { token, name: p.name, phone: p.phone })
    history.replaceState(null, '', '/asesores')
    if (local) change('done')
    else {
      try {
        setSecret(await setupAuthenticator())
        change('authenticator')
      } catch {
        change('done')
        notify('Tu cuenta ya está creada. Inicia sesión para configurar el autenticador.')
      }
    }
  }
  async function signup(data: FormData) {
    const p = {
      email: String(data.get('email')).trim().toLowerCase(),
      name: String(data.get('name')).trim(),
      phone: String(data.get('phone'))
        .replace(/[\s()-]/g, '')
        .replace(/^\+52/, ''),
    }
    if (p.name.length < 2 || !/^\d{10}$/.test(p.phone))
      throw Error('Revisa el nombre y los 10 dígitos de WhatsApp.')
    await api('inspectInvitation', { token, email: p.email })
    const verified = await startInvitedAccount(p.email, String(data.get('password')))
    setPerson(p)
    change('email')
    if (verified) await finish(p)
    else await sendInviteVerification()
  }
  return (
    <>
      <header>
        <a className="brand" href="/">
          <img src={logo} alt="" />
          Viva<strong>Casa</strong>
        </a>
      </header>
      <main className="joinPage">
        <section>
          <small>Red de asesores · Viva Casa</small>
          {state === 'loading' && <p role="status">Revisando invitación…</p>}
          {state === 'invalid' && <h1>Invitación no disponible</h1>}
          {state === 'form' && (
            <>
              <h1>Crea tu cuenta</h1>
              <p>Comparte casas y encuentra opciones para tus compradores como asesor externo.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const data = new FormData(e.currentTarget)
                  void run(() => signup(data))
                }}
              >
                <fieldset disabled={busy}>
                  <label>
                    Nombre y apellido
                    <input name="name" autoComplete="name" required minLength={2} maxLength={70} />
                  </label>
                  <label>
                    WhatsApp de México
                    <input
                      type="tel"
                      name="phone"
                      autoComplete="tel"
                      required
                      maxLength={22}
                      placeholder="10 dígitos"
                    />
                  </label>
                  <label>
                    Correo de la invitación
                    <input name="email" type="email" autoComplete="email" maxLength={254} required />
                  </label>
                  <label htmlFor="newPassword">Contraseña</label>
                  <div className="newPassword">
                    <input
                      type={show ? 'text' : 'password'}
                      id="newPassword"
                      name="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      placeholder="Mínimo 8 caracteres"
                    />
                    <button
                      type="button"
                      className="link"
                      aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      onClick={() => reveal((v) => !v)}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  {privacy && (
                    <a href={privacy} target="_blank" rel="noreferrer">
                      Aviso de privacidad
                    </a>
                  )}
                  <button className="save" disabled={!privacy || busy}>
                    {busy ? 'Un momento…' : 'Crear cuenta'} <ArrowRight />
                  </button>
                  {!privacy && <p>El registro está en pausa.</p>}
                </fieldset>
              </form>
            </>
          )}
          {state === 'email' && person && (
            <>
              <h1>Verifica tu correo</h1>
              <p>
                <strong>{person.email}</strong>
              </p>
              <p>
                {local
                  ? 'Confirma el correo para terminar tu registro.'
                  : 'Abre el enlace que te enviamos a tu correo. Después, vuelve aquí para terminar tu registro.'}
              </p>
              <button className="save" disabled={busy} onClick={() => run(() => finish(person))}>
                <MailCheck />
                {busy ? 'Verificando…' : local ? 'Verificar correo' : 'Ya verifiqué mi correo'}
              </button>
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await sendInviteVerification()
                    notify('Vuelve a revisar tu correo.')
                  })
                }
              >
                Reenviar verificación
              </button>
            </>
          )}
          {state === 'authenticator' && (
            <>
              <h1>Protege tu cuenta</h1>
              <p>Agrega esta clave privada en tu app de autenticación. No la compartas.</p>
              <p className="key">{secret}</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const code = String(new FormData(e.currentTarget).get('code'))
                  void run(async () => {
                    await verify(code)
                    setSecret('')
                    change('done')
                  })
                }}
              >
                <label>
                  Código de seis dígitos
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                  />
                </label>
                <button disabled={busy}>Confirmar código</button>
              </form>
            </>
          )}
          {state === 'done' && (
            <>
              <h1>¡Todo listo!</h1>
              <p>{person?.name}, ya eres parte de la red de asesores externos de Viva Casa.</p>
              <a className="button" href="/asesores">
                <Check />
                {local ? 'Entrar a mis propiedades' : 'Iniciar sesión'}
              </a>
            </>
          )}
          {status && (
            <p role="status" className="notice">
              {status}
            </p>
          )}
        </section>
        {state !== 'done' && <a href="/asesores">Ya tengo cuenta · Iniciar sesión</a>}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Join />)
