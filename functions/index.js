import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { createService } from './service.js'

const app = initializeApp()
const local =
  process.env.FUNCTIONS_EMULATOR === 'true' &&
  process.env.GCLOUD_PROJECT === 'demo-viva-fase4' &&
  process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080' &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9099' &&
  process.env.FIREBASE_STORAGE_EMULATOR_HOST === '127.0.0.1:9199'
let handler
export const viva = onCall(
  {
    region: 'us-east1',
    enforceAppCheck: !local,
    cors: local ? 'http://127.0.0.1:5173' : [/^https:\/\/viva-casa-leads\.(web\.app|firebaseapp\.com)$/],
    minInstances: 0,
    maxInstances: 2,
    concurrency: 4,
    memory: '512MiB',
    timeoutSeconds: 45,
  },
  async (req) => {
    if (!local && process.env.ENABLE_PORTAL !== 'true')
      throw new HttpsError('unavailable', 'Servicio en pausa.')
    if ((req.rawRequest.rawBody?.length || 0) > 1500000)
      throw new HttpsError('invalid-argument', 'Reduce las fotos.')
    try {
      handler ??= createService(
        getFirestore(app),
        getStorage(app).bucket(local ? 'demo-viva-fase4.appspot.com' : undefined),
        Date.now,
        local,
      )
      return await handler(req)
    } catch (error) {
      if (error instanceof HttpsError) throw error
      console.error('Error de operación', typeof error?.code === 'number' ? error.code : 'internal')
      throw new HttpsError('internal', 'No se completó la operación. Intenta de nuevo.')
    }
  },
)
