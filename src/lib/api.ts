import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions'
import {
  connectAuthEmulator,
  initializeAuth,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  getMultiFactorResolver,
  multiFactor,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
  type TotpSecret,
} from 'firebase/auth'
const env = import.meta.env
export const local = import.meta.env.DEV && import.meta.env.MODE === 'emulator'

export const privacy = local
  ? '/privacidad'
  : /^https:\/\/[^\s]+$/.test(env.VITE_PRIVACY_URL || '')
    ? env.VITE_PRIVACY_URL
    : ''
function connect() {
  const opts = local
    ? {
        projectId: 'demo-viva-fase4',
        apiKey: 'emulator-only',
        authDomain: '127.0.0.1',
        appId: '1:123:web:local',
      }
    : {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      }
  if (!local && (!env.VITE_APP_CHECK_KEY || Object.values(opts).some((v) => !v)))
    throw Error('Falta configurar el acceso seguro.')
  const app = initializeApp(opts)
  if (!local)
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(env.VITE_APP_CHECK_KEY),
      isTokenAutoRefreshEnabled: false,
    })
  const auth = initializeAuth(app, { persistence: browserSessionPersistence })
  const functions = getFunctions(app, 'us-east1')
  if (local) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFunctionsEmulator(functions, '127.0.0.1', 5001)
  }
  return { auth, call: httpsCallable(functions, 'viva', { timeout: 48000 }) }
}
let current: ReturnType<typeof connect> | undefined
const client = () => (current ??= connect())
export async function api<T = unknown>(action: string, data: object = {}): Promise<T> {
  if (action === 'register' && !privacy)
    throw Error('Registro en pausa hasta publicar el aviso de privacidad.')
  const { auth, call } = client()
  await auth.authStateReady()
  return (await call({ ...data, action })).data as T
}
export type Member = { name: string; role: 'admin' | 'advisor' | 'external'; uid: string }
export async function session() {
  const { auth } = client()
  await auth.authStateReady()
  return auth.currentUser ? api<Member>('session') : null
}
let resolver: MultiFactorResolver | undefined, secret: TotpSecret | undefined
export async function logout() {
  resolver = undefined
  secret = undefined
  if (current) await signOut(current.auth)
}
export async function login(email: string, password: string) {
  await logout()
  const { auth } = client()
  try {
    await signInWithEmailAndPassword(auth, email, password)
    if (local) {
      await api('session')
      return null
    }
    await api('enroll')
    const user = auth.currentUser!
    if (multiFactor(user).enrolledFactors.length) throw Error()
    secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(user).getSession())
    return secret.secretKey
  } catch (e) {
    if ((e as MultiFactorError).code === 'auth/multi-factor-auth-required') {
      resolver = getMultiFactorResolver(auth, e as MultiFactorError)
      if (resolver.hints.some((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)) return ''
    }
    await logout()
    throw Error('Revisa tus credenciales y el acceso con tu administrador.')
  }
}
export async function verify(code: string) {
  if (secret) {
    const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, code)
    await multiFactor(client().auth.currentUser!).enroll(assertion, 'Viva Casa')
    await logout()
    return null
  }
  const hint = resolver?.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)
  if (!hint || !resolver) throw Error('Vuelve a iniciar sesión.')
  await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code))
  resolver = undefined
  try {
    return await session()
  } catch {
    await logout()
    throw Error('Acceso restringido.')
  }
}

export async function recover(email: string) {
  const { auth } = client()
  auth.languageCode = 'es'
  try {
    await sendPasswordResetEmail(auth, email)
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code !== 'auth/user-not-found' && code !== 'auth/user-disabled')
      throw Error('No pudimos procesar la solicitud. Revisa tu correo e intenta más tarde.')
  }
}
