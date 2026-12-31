// Solo arranca dentro de emulators:exec. Sin credenciales de Google.
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { createServer } from 'vite'
const projectId = 'demo-viva-fase4'
for (const [key, target] of Object.entries({
  GCLOUD_PROJECT: projectId,
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
})) {
  if (process.env[key] !== target) throw Error('Falta el emulador local ' + key)
}
const app = initializeApp({ projectId })
for (const [uid, role, name] of [
  ['admin', 'admin', 'Administración'],
  ['asesor', 'advisor', 'Laura Reyes'],
  ['asesor2', 'advisor', 'Daniel Ruiz'],
  ['externo', 'external', 'Claudia Ríos'],
  ['externo2', 'external', 'Jorge Peña'],
]) {
  await getAuth(app).createUser({
    uid,
    email: uid + '@viva.test',
    emailVerified: true,
    password: 'VivaLocal-2026',
  })
  await getFirestore(app)
    .doc('staff/' + uid)
    .set({ active: true, role, name })
}
const { loadFixtures } = await import('./fixtures.mjs')
await loadFixtures(getFirestore(app))
const server = await createServer({ mode: 'emulator' })
await server.listen()
server.printUrls()
