import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { randomBytes } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { createService } from '../service.js'
import {
  cap,
  docKey,
  staffRole,
  match,
  own,
  encode,
  adminPatch,
  publicLead,
  intake,
  cleanHome,
} from '../policy.js'
const now = Date.now()
const token = () => randomBytes(32).toString('hex')
const buyer = {
  kind: 'buy',
  town: 'Juárez',
  col: 'Mirador',
  price: 800000,
  name: 'Prueba',
  permission: true,
  tel: '8100000000',
}
const house = {
  street: 'Calle Roble',
  number: '125',
  unit: token().slice(0, 10),
  tieneEscrituras: 'propias',
  ocupacion: 'desocupada',
  predialAlCorriente: 'si',
  situacionCredito: 'libre',
  type: 'Casa',
  town: 'Juárez',
  col: 'Mirador',
  price: 770000,
  verified: true,
  rooms: '2',
  baths: '1',
  ref: 'VC-14',
  payment: ['Banco'],
  live: true,
  photos: [],
}
const user = (uid) => ({
  uid,
  token: {
    email_verified: true,
    auth_time: Math.floor(now / 1000),
    firebase: { sign_in_second_factor: 'totp' },
  },
})
const pic = async () =>
  'data:image/jpeg;base64,' +
  (
    await sharp({ create: { width: 1100, height: 600, channels: 3, background: 'orange' } })
      .jpeg()
      .withMetadata()
      .toBuffer()
  ).toString('base64')

test('Registro mínimo, sin privilegios, NSS ni precios ambiguos', () => {
  for (const patch of [
    { permission: false },
    { tel: '528100000000' },
    { price: 770 },
    { status: 'nuevo' },
    { nss: 'xxx' },
    { owner: 'abc' },
  ])
    assert.throws(() => intake({ ...buyer, ...patch }))
  assert.equal(intake({ ...buyer, price: null }).presupuestoMax, null)
  assert.throws(() => adminPatch({ 'infonavit.nss': 'xxx' }, false))
  assert.deepEqual(
    publicLead({ infonavit: { nss: 'x', nssImageUrl: 'y', precalificacion: 'ok' }, nss: 'x' }),
    { infonavit: { precalificacion: 'ok' } },
  )
})
test('Cuenta verificada, rol activo, segundo factor y vigencia obligatorios', () => {
  const ok = { role: 'admin', active: true }
  const a = user('abc')
  for (const patch of [{ email_verified: false }, { firebase: {} }, { auth_time: 1 }])
    assert.throws(() => staffRole({ ...a, token: { ...a.token, ...patch } }, ok, now))
  assert.throws(() => staffRole(a, { ...ok, active: false }, now))
  assert.throws(() => own({ role: 'advisor', uid: 'B' }, { owner: 'A' }))
  assert.equal(staffRole(a, ok, now).role, 'admin')
})
test('Cruces por consentimiento, vigencia, presupuesto, zona, recámaras y pago', () => {
  const h = { ...cleanHome(house), confirmedAt: now }
  const q = { town: 'juarez', col: 'MIRADOR', confirmedAt: now, price: 800000, permission: true }
  assert.ok(match(h, q, now))
  for (const patch of [
    { permission: false },
    { price: 740000 },
    { rooms: '3' },
    { pay: 'Contado' },
    { col: 'Otra' },
    { confirmedAt: 0 },
  ])
    assert.ok(!match(h, { ...q, ...patch }, now))
  assert.ok(!match({ ...h, confirmedAt: 0 }, q, now))
  assert.throws(() => cleanHome({ ...house, verified: false }))
  assert.throws(() => cap(9, 2, 10))
})
test('JPEG real, sin EXIF, dimensión y peso acotados', async () => {
  const out = await encode(await pic())
  const meta = await sharp(out).metadata()
  assert.equal(meta.exif, undefined)
  assert.equal(meta.width, 1000)
  assert.ok(out.length <= 204800)
  for (const bad of [
    'data:image/jpeg;base64,AAAA',
    'data:image/png;base64,AA',
    'data:image/jpeg;base64,' + 'a'.repeat(280000),
  ])
    await assert.rejects(encode(bad))
})
const host = process.env.FIRESTORE_EMULATOR_HOST
test(
  'Emulador aislado · permisos, altas, fotos, inventario, archivo y topes',
  { skip: !host },
  async (t) => {
    assert.match(host, /^127\.0\.0\.1:\d+$/)
    const projectId = 'demo-viva-fase4'
    const app = initializeApp({ projectId })
    const db = getFirestore(app)
    t.after(async () => {
      await db.terminate()
      await deleteApp(app)
    })
    const files = new Map()
    const bucket = {
      file: (path) => ({
        save: async (bytes) => files.set(path, bytes),
        download: async () => [files.get(path)],
        delete: async () => files.delete(path),
      }),
    }
    const run = createService(db, bucket)
    const call = (action, d = {}, uid) =>
      run({ data: { action, ...d }, auth: uid ? user(uid) : undefined, rawRequest: { ip: token() } })
    const suffix = token().slice(0, 8)
    const a = 'a' + suffix,
      b = 'b' + suffix,
      admin = 'boss' + suffix
    for (const uid of [a, b, admin])
      await db.doc('staff/' + uid).set({ active: true, role: uid === admin ? 'admin' : 'advisor' })
    const key = token(),
      id = docKey(key)
    const req = {
      kind: 'buy',
      token: key,
      values: { ...buyer, tel: '81' + String(Date.now()).slice(-8) },
    }
    await call('register', req)
    await call('register', req)
    await assert.rejects(call('register', { ...req, values: { ...buyer, name: 'Otro' } }))
    await call('extra', { kind: 'buy', token: key, values: { rooms: '2', pay: 'Banco' } })
    await assert.rejects(call('contact', { kind: 'buy', id }, a))
    await assert.rejects(call('contacts', { kind: 'sell' }))
    assert.equal((await call('contact', { kind: 'buy', id }, admin)).pago, 'Banco')
    const photo = await pic()
    const home = await call('save', { values: { ...house, photos: [photo] } }, a)
    assert.equal((await call('homes', {}, b)).rows.length, 0)
    await assert.rejects(call('pictures', { kind: 'home', ...home }, b))
    await assert.rejects(call('save', { ...home, values: house, version: 1 }, b))
    assert.ok((await call('home', home, admin)).found.includes(id))
    const data = await call('home', home, a)
    assert.ok(data.found.length > 0 && data.found.every((x) => x === null))
    assert.equal((await call('pictures', { kind: 'home', ...home }, a)).length, 1)
    await assert.rejects(call('save', { values: { ...house, photos: data.photos } }, b))
    await call('archive', { kind: 'buy', id, archived: true }, admin)
    assert.ok(!(await call('home', home, admin)).found.includes(id))
    await assert.rejects(call('maintenance', {}, a))
    const orphan = 'inventory/' + home.id + '/unused.jpg'
    files.set(orphan, true)
    await db
      .collection('mediaJobs')
      .add({ target: 'properties/' + home.id, paths: [orphan, ...data.photos], after: now - 10000 })
    await call('maintenance', {}, admin)
    assert.ok(files.has(data.photos[0]) && !files.has(orphan))
    await call('pause', { ...home, version: 1 }, a)
    await assert.rejects(call('save', { values: house, ...home, version: 1 }, a))
    assert.equal((await call('home', home, a)).live, false)
    const sale = { kind: 'sell', token: token() }
    await call('register', {
      ...sale,
      values: { ...req.values, kind: 'sell', type: 'Casa', price: null },
    })
    await call('extra', { ...sale, values: { photos: [photo] } })
    assert.equal((await call('pictures', { id: docKey(sale.token), kind: 'sell' }, admin)).length, 1)
    process.env.MAX_PHOTOS_DAY = '0'
    await assert.rejects(call('save', { values: { ...house, photos: [photo] } }, a), {
      code: 'resource-exhausted',
    })
    delete process.env.MAX_PHOTOS_DAY
    const rest =
      'http://' + host + '/v1/projects/' + projectId + '/databases/(default)/documents/leads/' + id
    assert.equal((await fetch(rest)).status, 403)
    assert.equal(
      (
        await fetch(rest, {
          method: 'PATCH',
          body: '{"fields":{}}',
          headers: { 'content-type': 'application/json' },
        })
      ).status,
      403,
    )
  },
)
