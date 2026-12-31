import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { createService } from '../service.js'

test(
  'Invitación sin destinatario, revocable y de un uso entre cuentas verificadas',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST },
  async (t) => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/)
    const app = initializeApp({ projectId: 'demo-viva-fase4' })
    const db = getFirestore(app)
    t.after(async () => {
      await db.terminate()
      await deleteApp(app)
    })
    let now = Date.now()
    const run = createService(db, null, () => now)
    const uid = randomUUID(),
      admin = randomUUID(),
      other = randomUUID(),
      suspended = randomUUID()
    const email = uid + '@viva.test'
    const call = (id, action, d = {}, token = {}) =>
      run({
        data: { action, ...d },
        rawRequest: { ip: uid },
        auth: id
          ? {
              uid: id,
              token: {
                auth_time: Math.floor(now / 1000),
                email,
                email_verified: true,
                firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' },
                ...token,
              },
            }
          : undefined,
      })
    for (const [id, role] of [
      [admin, 'admin'],
      [suspended, 'external'],
      [other, 'advisor'],
    ])
      await db.doc('staff/' + id).set({ role, active: id !== suspended, name: id })
    for (const id of [null, other, suspended]) {
      await assert.rejects(call(id, 'createInvitation'))
      await assert.rejects(call(id, 'listInvitations'))
    }
    const issue = () => call(admin, 'createInvitation')
    await assert.rejects(call(admin, 'createInvitation', { email }))
    const link = await issue()
    assert.equal(link.expiresAt, now + 72 * 3600000)
    assert.ok(
      !JSON.stringify((await db.doc('staffInvitations/' + link.id).get()).data()).includes(link.token),
    )
    assert.ok(!('email' in link))
    assert.equal((await db.doc('staffInvitations/' + link.id).get()).get('email'), undefined)
    const legacy = await issue()
    await db.doc('staffInvitations/' + legacy.id).set({
      status: 'pending',
      email,
      createdAt: now,
      expiresAt: legacy.expiresAt,
      createdBy: admin,
    })
    await assert.rejects(call(other, 'revokeInvitation', { id: link.id }))
    assert.deepEqual(await call(null, 'inspectInvitation', { token: link.token }), {
      expiresAt: link.expiresAt,
    })
    for (const address of [email, 'another@viva.test']) {
      await call(null, 'inspectInvitation', { token: link.token, email: address })
    }
    await assert.rejects(
      call(null, 'inspectInvitation', { token: legacy.token, email: 'wrong@viva.test' }),
    )
    await call(null, 'inspectInvitation', { token: legacy.token, email })
    const fields = { token: link.token, name: 'Nueva asesora', phone: '0000000011' }
    const accept = (id, input = fields, token = {}) => call(id, 'acceptInvitation', input, token)
    await assert.rejects(accept(null))
    await assert.rejects(accept(uid, fields, { email_verified: false }))
    await assert.rejects(accept(uid, { ...fields, token: legacy.token }, { email: 'wrong@viva.test' }))
    await assert.rejects(accept(uid, { ...fields, email: 'spoof@viva.test' }))
    await assert.rejects(accept(uid, { ...fields, role: 'admin' }))
    await assert.rejects(accept(uid, { ...fields, password: 'invalid' }))
    await assert.rejects(accept(suspended))
    await assert.rejects(accept(admin))
    await assert.rejects(call(uid, 'localInviteCode', { token: link.token }))
    await call(admin, 'revokeInvitation', { id: link.id })
    await assert.rejects(accept(uid))
    const second = await issue()
    now = second.expiresAt
    await assert.rejects(accept(uid, { ...fields, token: second.token }))
    const last = await issue()
    const data = { ...fields, token: last.token }
    const rival = randomUUID()
    const rivalEmail = rival + '@viva.test'
    const results = await Promise.allSettled([
      accept(uid, data),
      accept(rival, data, { email: rivalEmail }),
    ])
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
    const [winner, loser, verified] =
      results[0].status === 'fulfilled' ? [uid, rival, email] : [rival, uid, rivalEmail]
    assert.equal((await db.doc('staff/' + loser).get()).exists, false)
    assert.equal((await db.doc('staff/' + winner).get()).get('email'), verified)
    await assert.rejects(accept(uid, data))
    await assert.rejects(call(null, 'inspectInvitation', { token: last.token }))
    await assert.rejects(call(admin, 'revokeInvitation', { id: last.id }))
    await assert.rejects(call(winner, 'createInvitation'))
    await assert.rejects(call(winner, 'session', {}, { firebase: { sign_in_provider: 'password' } }))
    assert.equal((await call(winner, 'session')).role, 'external')
    assert.equal((await db.doc('staff/' + winner).get()).get('invitedBy'), admin)
    assert.equal((await db.doc('staff/' + suspended).get()).get('active'), false)
    const listing = await call(admin, 'listInvitations')
    assert.equal(listing.rows.find((r) => r.id === last.id).email, verified)
    assert.equal(listing.rows.find((r) => r.id === link.id).email, '')
    assert.deepEqual(
      listing.rows
        .filter((r) => [last.id, second.id, link.id].includes(r.id))
        .map((r) => r.status)
        .sort(),
      ['accepted', 'expired', 'revoked'],
    )
    assert.ok(!JSON.stringify(listing).includes(last.token))
  },
)
