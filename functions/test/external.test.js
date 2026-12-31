import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { createService } from '../service.js'
import { staffRole } from '../policy.js'

const role = { role: 'external', active: true }
const auth = (uid) => ({
  uid,
  token: {
    auth_time: Date.now() / 1000,
    email_verified: true,
    firebase: { sign_in_second_factor: 'totp' },
  },
})
test('El acceso externo exige alta activa y segundo factor', () => {
  const session = auth('socio')
  assert.equal(staffRole(session, role, Date.now()).role, 'external')
  assert.throws(() => staffRole(session, { ...role, active: false }, Date.now()))
  session.token.firebase = {}
  assert.throws(() => staffRole(session, role, Date.now()))
})
test(
  'Carteras externas aisladas, cruces anónimos y solicitudes mediadas',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST },
  async (t) => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^127\.0\.0\.1:\d+$/)
    const app = initializeApp({ projectId: 'demo-viva-fase4' })
    const db = getFirestore(app)
    t.after(async () => {
      await db.terminate()
      await deleteApp(app)
    })
    const [admin, a, b, internal] = Array.from({ length: 4 }, () => randomUUID())
    for (const uid of [admin, a, b, internal])
      await db
        .doc('staff/' + uid)
        .set({
          name: uid,
          active: true,
          role: uid === admin ? 'admin' : uid === internal ? 'advisor' : 'external',
        })
    const run = createService(db, null)
    const call = (uid, action, params = {}) => run({ data: { action, ...params }, auth: auth(uid) })
    const town = 'Juárez',
      locality = 'Zona ' + randomUUID().slice(0, 8)
    const values = {
      town,
      col: locality,
      street: 'Olmos',
      number: '714',
      unit: '',
      type: 'Casa',
      rooms: '2',
      baths: '1',
      price: 980000,
      ref: 'Solo del captador',
      verified: true,
      payment: ['Banco'],
      photos: [],
      live: true,
      tieneEscrituras: 'propias',
      ocupacion: 'desocupada',
      predialAlCorriente: 'si',
      situacionCredito: 'libre',
    }
    const home = await call(b, 'save', { values })
    const tel = '00' + String(Date.now()).slice(-8)
    const input = {
      kind: 'buy',
      token: randomBytes(32).toString('hex'),
      values: {
        name: 'Rosa',
        town,
        col: locality,
        price: 1000000,
        tel,
        rooms: '2',
        pay: 'Banco',
        permission: true,
      },
    }
    await assert.rejects(call(internal, 'newBuyer', input))
    await assert.rejects(
      call(a, 'newBuyer', { ...input, values: { ...input.values, permission: false } }),
    )
    await assert.rejects(call(a, 'newBuyer', { ...input, values: { ...input.values, assignedTo: b } }))
    const buyer = { kind: 'buy', ...(await call(a, 'newBuyer', input)) }
    assert.equal((await call(a, 'newBuyer', input)).id, buyer.id)
    assert.equal((await call(b, 'cases', { kind: 'buy' })).rows.length, 0)
    assert.deepEqual((await call(a, 'homes')).rows, [])
    assert.deepEqual((await call(b, 'home', home)).found, [null])
    assert.deepEqual((await call(admin, 'home', home)).found, [buyer.id])
    const opt = (await call(a, 'task', buyer)).options[0]
    assert.deepEqual(
      Object.keys(opt).sort(),
      ['id', 'col', 'price', 'rooms', 'baths', 'payment', 'reviewState', 'canOpen', 'intro'].sort(),
    )
    assert.equal(opt.canOpen, false)
    assert.notEqual(opt.id, home.id)
    assert.equal((await call(admin, 'task', buyer)).options[0].ownerName, b)
    const pair = { ...buyer, property: opt.id }
    for (const [who, act, params] of [
      [a, 'home', home],
      [a, 'home', { id: opt.id }],
      [a, 'pictures', { kind: 'home', ...home }],
      [a, 'pause', { ...home, version: 1 }],
      [a, 'save', { ...home, version: 1, values }],
      [b, 'task', buyer],
      [b, 'qualify', buyer],
      [b, 'introduce', pair],
      [internal, 'task', buyer],
      [a, 'cases', { kind: 'sell' }],
      [a, 'roster'],
      [a, 'contacts', { kind: 'buy' }],
      [a, 'duplicates'],
      [a, 'introductions'],
      [a, 'assign', { ...buyer, uid: b, revision: 0 }],
      [a, 'introduce', { ...buyer, property: home.id }],
      [a, 'introduce', { ...pair, note: tel }],
      [a, 'follow', { ...pair, version: 0, stage: 'Contactado', note: '', date: '' }],
    ])
      await assert.rejects(call(who, act, params))
    await assert.rejects(call(admin, 'assign', { ...buyer, uid: internal, revision: 0 }))
    await Promise.all([call(a, 'introduce', pair), call(a, 'introduce', pair)])
    const list = (await call(admin, 'introductions')).filter((x) => x.buyer === buyer.id)
    assert.equal(list.length, 1)
    assert.equal(list[0].owner, b)
    assert.equal(list[0].current, true)
    assert.equal((await call(a, 'task', buyer)).options[0].intro, 'pending')
    const ticket = { id: list[0].id }
    await assert.rejects(call(b, 'attendIntro', ticket))
    await call(admin, 'follow', {
      ...buyer,
      property: home.id,
      version: 0,
      date: '2030-11-01',
      stage: 'Contactado',
      note: 'Dato privado',
    })
    await call(admin, 'attendIntro', ticket)
    assert.deepEqual((await call(a, 'task', buyer)).options[0], { ...opt, intro: 'attended' })
    assert.ok(!JSON.stringify((await call(a, 'cases', { kind: 'buy' })).rows).includes(home.id))
    const next = await call(a, 'newBuyer', { ...input, token: randomBytes(32).toString('hex') })
    const other = (await call(a, 'task', { kind: 'buy', id: next.id })).options[0]
    assert.notEqual(other.id, opt.id)
    await assert.rejects(call(a, 'introduce', { ...pair, id: next.id }))
    await call(b, 'pause', { ...home, version: 1 })
    await assert.rejects(call(a, 'introduce', pair))
    const stale = await call(a, 'task', buyer)
    assert.deepEqual(stale.options, [])
    assert.deepEqual(stale.history, [])
  },
)
