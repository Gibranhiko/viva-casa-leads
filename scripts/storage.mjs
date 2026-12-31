import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage'
import assert from 'node:assert/strict'
const env = await initializeTestEnvironment({
  projectId: 'demo-viva-fase4',
  storage: { host: '127.0.0.1', port: 9199 },
})
try {
  for (const path of ['seller-photos/demo/1.jpg', 'inventory/demo/2.jpg', 'nss/demo.png']) {
    await env.withSecurityRulesDisabled(async (ctx) =>
      uploadBytes(ref(ctx.storage(), path), new Uint8Array([1, 2])),
    )
    for (const ctx of [
      env.unauthenticatedContext(),
      env.authenticatedContext('uid-test', { email_verified: true, admin: true }),
    ]) {
      const file = ref(ctx.storage(), path)
      for (const task of [
        () => uploadBytes(file, new Uint8Array([1])),
        () => getBytes(file),
        () => deleteObject(file),
      ]) {
        const e = await assertFails(task())
        assert.equal(e.code, 'storage/unauthorized')
      }
    }
  }
  console.log('18 Storage denials OK')
} finally {
  await env.cleanup()
}
