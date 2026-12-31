import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { createService } from '../service.js'
import { cleanHome, docKey, match, extras } from '../policy.js'
import { screening } from '../review.js'
const uid = () => randomUUID().slice(0, 8)
const house = {
  type: 'Casa',
  town: 'Juárez',
  col: 'Monteverde',
  price: 950000,
  verified: true,
  rooms: '2',
  baths: '1',
  ref: 'Prueba',
  payment: ['Banco'],
  live: true,
  photos: [],
  street: 'Calle Peñón',
  number: '032',
  unit: uid(),
  tieneEscrituras: 'propias',
  ocupacion: 'desocupada',
  predialAlCorriente: 'si',
  situacionCredito: 'libre',
}
test('Se distingue falta de revisión de alertas confirmadas', () => {
  assert.equal(extras({ tieneEscrituras: 'no_tiene' }, true).reviewState, 'Bloqueada')
  assert.equal(
    extras(
      {
        tieneEscrituras: 'propias',
        ocupacion: 'habitada',
        predialAlCorriente: 'si',
        situacionCredito: 'libre',
      },
      true,
    ).reviewState,
    'Por revisar',
  )
  assert.throws(() => extras({ redFlags: [] }, true))
  assert.equal(screening({}).reviewState, 'Por revisar')
  assert.equal(screening(house).reviewState, 'Revisada')
  assert.equal(screening({ ...house, predialAlCorriente: 'no' }).reviewState, 'Con alertas')
  for (const patch of [
    { ocupacion: 'invadida' },
    { tieneEscrituras: 'no_tiene' },
    { predialAlCorriente: 'no_se' },
    { number: '' },
  ]) {
    assert.throws(() => cleanHome({ ...house, ...patch }))
    assert.equal(cleanHome({ ...house, ...patch, live: false }).live, false)
  }
  const now = Date.now()
  assert.ok(
    match(
      { ...cleanHome(house), confirmedAt: now },
      { confirmedAt: now, col: 'Monte Verde', town: 'juarez', price: 950000, permission: true },
      now,
    ),
  )
})
const host = process.env.FIRESTORE_EMULATOR_HOST
test(
  'Una sola propiedad por dirección, dos interiores distintos y seguimiento por responsable',
  { skip: !host },
  async (t) => {
    assert.match(host, /^127\.0\.0\.1:\d+$/)
    const app = initializeApp({ projectId: 'demo-viva-fase4' })
    const db = getFirestore(app)
    t.after(async () => {
      await db.terminate()
      await deleteApp(app)
    })
    const run = createService(db, null)
    const [admin, a, b] = [uid(), uid(), uid()]
    const call = (who, action, params = {}) =>
      run({
        data: { action, ...params },
        auth: who
          ? {
              uid: who,
              token: {
                auth_time: Date.now() / 1000,
                email_verified: true,
                firebase: { sign_in_second_factor: 'totp' },
              },
            }
          : undefined,
        rawRequest: { ip: uid() },
      })
    for (const name of [admin, a, b])
      await db
        .doc('staff/' + name)
        .set({ name, role: name === admin ? 'admin' : 'advisor', active: true })
    const pair = await Promise.all([
      call(a, 'save', { values: house }),
      call(b, 'save', { values: { ...house, col: 'Monte Verde', street: 'PENON', number: '32' } }),
    ])
    assert.equal(pair.filter((x) => x.id).length, 1)
    assert.equal(pair.filter((x) => x.duplicate).length, 1)
    const id = pair.find((x) => x.id).id,
      creator = pair[0].id ? a : b,
      other = creator === a ? b : a
    const second = await call(other, 'save', { values: { ...house, unit: uid() } })
    assert.notEqual(second.id, id)
    await assert.rejects(call(other, 'duplicates'))
    await assert.rejects(call(other, 'home', { id }))
    await call(creator, 'attention', { id })
    assert.equal((await call(admin, 'home', { id })).attention, true)
    const register = async (kind) => {
      const token = randomBytes(32).toString('hex')
      await call(null, 'register', {
        kind,
        token,
        values: {
          name: 'Prueba',
          estadoCivil: 'casado',
          town: house.town,
          col: 'Monte Verde',
          price: 1000000,
          permission: true,
          tel:
            '00' +
            Math.floor(Math.random() * 1e8)
              .toString()
              .padStart(8, '0'),
          ...(kind === 'sell' ? { type: 'Casa' } : {}),
        },
      })
      return { kind, id: docKey(token) }
    }
    const buy = await register('buy')
    await assert.rejects(call(a, 'assign', { ...buy, uid: a, revision: 0 }))
    await assert.rejects(call(other, 'task', buy))
    await call(admin, 'assign', { ...buy, uid: other, revision: 0 })
    const task = await call(other, 'task', buy)
    const cross = task.options.find((h) => !h.canOpen && h.price === house.price)
    assert.ok(
      cross && !cross.canOpen && !('street' in cross) && !('ref' in cross) && !('ownerName' in cross),
    )
    assert.notEqual(cross.id, id)
    const follow = {
      ...buy,
      property: cross.id,
      stage: 'Visita agendada',
      note: 'Prueba',
      date: '2030-12-15',
      version: 0,
    }
    await call(other, 'follow', follow)
    await assert.rejects(call(other, 'follow', follow))
    assert.equal((await call(admin, 'task', buy)).options.find((x) => x.id === id).stage, follow.stage)
    await call(admin, 'assign', { ...buy, uid: creator, revision: 1 })
    await assert.rejects(call(other, 'task', buy))
    await assert.rejects(call(other, 'follow', { ...follow, version: 1 }))
    const sale = await register('sell')
    await call(admin, 'assign', { ...sale, uid: other, revision: 0 })
    await assert.rejects(call(creator, 'save', { values: house, sellerId: sale.id }))
    const duplicate = await call(other, 'save', { values: house, sellerId: sale.id })
    assert.ok(duplicate.duplicate)
    const report = (await call(admin, 'duplicates')).find((x) => x.sellerId === sale.id)
    await call(admin, 'resolve', { id: report.id, link: true })
    assert.equal((await call(other, 'task', sale)).propertyId, id)
    assert.equal((await call(admin, 'home', { id })).owner, creator)
    assert.equal((await call(admin, 'home', { id })).live, false)
    assert.ok((await call(admin, 'task', buy)).history.some((x) => x.property === id))
    const lead = await register('sell')
    const linked = await call(admin, 'save', { values: { ...house, unit: uid() }, sellerId: lead.id })
    assert.equal((await call(admin, 'task', lead)).propertyId, linked.id)
    const file = await call(admin, 'file', { kind: 'home', ...linked })
    assert.equal(file.estadoCivil, 'casado')
    await call(admin, 'saveFile', {
      ...lead,
      version: file.version,
      estadoCivil: 'casado',
      checklist: { matrimonio: 'received' },
    })
    assert.equal(
      (await call(admin, 'file', { kind: 'home', ...linked })).checklist.matrimonio,
      'received',
    )
    await call(admin, 'update', { ...lead, patch: { tieneEscrituras: 'no_tiene', redFlags: [] } })
    assert.equal((await call(admin, 'home', linked)).live, false)
    assert.equal((await call(admin, 'home', linked)).reviewState, 'Bloqueada')
    assert.ok((await call(admin, 'task', lead)).redFlags.includes('sin_escrituras'))
    await assert.rejects(
      call(admin, 'save', { ...linked, version: 2, values: { ...house, unit: uid() } }),
    )
  },
)
