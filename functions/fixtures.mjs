import { createHash } from 'node:crypto'
import { createService } from './service.js'
const J = 'Juárez',
  G = 'Guadalupe',
  M = 'Monteverde',
  V = 'Valle Real',
  L = 'Linda Vista',
  P = 'La Pastora',
  I = 'Infonavit',
  B = 'Banco',
  C = 'Contado'
const customers = [
  ['Marisol', J, M, 1050000, '2', I],
  ['Diego', J, '', 1150000, '3', B],
  ['Iván', J, M, 900000],
  ['Paula', G, L, 1950000, '3', B],
  ['Sofía', G, '', 2100000],
  ['René', G, P, 1800000, '2', I],
  ['Nora', J, 'Monte Verde', 1200000],
  ['Luz', J, M, null],
  ['Olga', J, V, 1070000],
  ['Raúl', G, P, 1590000],
  ['Elena', G, 'Contry', 1730000],
]
const homes = [
  ['VC-G03', 'asesor2', G, 'Contry', 1730000, '3', [B, I]],
  ['VC-J03', 'asesor', J, V, 1100000, '3', [B]],
  ['VC-J02', 'asesor2', J, M, 1020000, '3', [B]],
  ['VC-G02', 'asesor', G, P, 1670000, '2', [C]],
  ['VC-J01', 'asesor', J, M, 950000, '2', [I, B]],
  ['VC-G01', 'asesor2', G, L, 1870000, '3', [B]],
]

const addresses = {
  'VC-J01': ['Robles', '101'],
  'VC-J02': ['Acacias', '52'],
  'VC-J03': ['Río Azul', '27'],
  'VC-G01': ['Jardines', '204'],
  'VC-G02': ['Olivos', '310'],
  'VC-G03': ['Naranjos', '78'],
}
const answers = {
  tieneEscrituras: 'propias',
  ocupacion: 'desocupada',
  predialAlCorriente: 'si',
  situacionCredito: 'libre',
  condicionFisica: 'buena',
  luzEstado: 'activo',
  aguaEstado: 'activo',
}
export async function loadFixtures(db) {
  if (
    !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST) ||
    db.projectId !== 'demo-viva-fase4'
  )
    throw Error('Solo en emulador')
  const run = createService(db, null, Date.now, true)
  const call = (action, args, uid = 'admin') =>
    run({
      data: { action, ...args },
      auth: uid ? { uid, token: { email_verified: true, auth_time: Date.now() / 1000 } } : undefined,
      rawRequest: { ip: 'fixtures-' + args.token },
    })
  const leads = []
  for (const [i, [name, town, col, price, rooms, pay]] of customers.entries()) {
    const kind = i < 8 ? 'buy' : 'sell'
    const token = createHash('sha256')
      .update('test-local-vc-nl-fase4-2026-' + i)
      .digest('hex')
    const tel = '00000001' + String(i + 1).padStart(2, '0')
    let id = createHash('sha256')
      .update('intake:' + token)
      .digest('hex')
    if (i === 10) {
      const recorded = await db.collection('seller-leads').where('whatsapp', '==', tel).limit(1).get()
      if (!recorded.empty) id = recorded.docs[0].id
    }
    const ref = db.doc((kind === 'buy' ? 'leads/' : 'seller-leads/') + id)
    if (!(await ref.get()).exists) {
      await call(
        'register',
        {
          kind,
          token,
          values: {
            town,
            col,
            price,
            name,
            tel,
            permission: true,
            source: 'directo',
            ...(kind === 'sell' ? { type: 'Casa' } : {}),
          },
        },
        null,
      )
      if (rooms) await call('extra', { kind, token, values: { rooms, pay } }, null)
    }
    const row = await call('task', { kind, id })
    if (!row.assignedTo && [0, 1, 3, 4, 6, 8, 9].includes(i))
      await call('assign', {
        kind,
        id,
        revision: row.revision,
        uid: [0, 4, 8].includes(i) ? 'asesor' : 'asesor2',
      })
    leads.push(id)
  }
  const existing = (await call('homes', {})).rows
  for (const [ref, owner, town, col, price, rooms, payment] of homes) {
    const saved = existing.find((r) => r.ref === ref && r.owner === owner)
    if (saved?.addressKey) continue
    const [street, number] = addresses[ref]
    const home = await call(
      'save',
      {
        ...(saved ? { id: saved.id, version: saved.version } : {}),
        values: {
          town,
          col,
          price,
          type: 'Casa',
          rooms,
          baths: '2',
          ref,
          photos: [],
          payment,
          live: true,
          verified: true,
          street,
          number,
          unit: '',
          ...answers,
          ...(ref === 'VC-G02' ? { predialAlCorriente: 'no' } : {}),
        },
      },
      owner,
    )
    if (ref === 'VC-G03') await call('pause', { id: home.id, version: (saved?.version || 0) + 1 }, owner)
  }
  const olga = await call('task', { kind: 'sell', id: leads[8] })
  if (!olga.street)
    await call(
      'qualify',
      {
        kind: 'sell',
        id: olga.id,
        revision: olga.revision,
        values: {
          town: J,
          col: V,
          price: 1070000,
          type: 'Casa',
          rooms: '3',
          baths: '2',
          status: 'contactado',
          nextDate: '',
          followNote: 'Verificar documentos con la propietaria antes de activar.',
          street: 'Cipreses',
          number: '14',
          unit: '',
          ...answers,
          tieneEscrituras: 'no_tiene',
          predialAlCorriente: 'no',
        },
      },
      'asesor',
    )
  const elena = await call('task', { kind: 'sell', id: leads[10] })
  const all = (await call('homes', {})).rows
  const contry = all.find((x) => x.ref === 'VC-G03')
  const robles = all.find((x) => x.ref === 'VC-J01')
  const linda = all.find((x) => x.ref === 'VC-G01')
  const toForm = (h) =>
    Object.fromEntries(
      [
        'town',
        'col',
        'type',
        'rooms',
        'baths',
        'price',
        'ref',
        'photos',
        'payment',
        'street',
        'number',
        'unit',
        ...Object.keys(answers),
      ].map((k) => [k, h[k]]),
    )
  if (!elena.propertyId) {
    await call('qualify', {
      kind: 'sell',
      id: elena.id,
      revision: elena.revision,
      values: {
        town: G,
        col: 'Contry',
        price: 1730000,
        type: 'Casa',
        rooms: '3',
        baths: '2',
        status: 'nuevo',
        nextDate: '',
        followNote: '',
        street: 'Naranjos',
        number: '78',
        unit: '',
        ...answers,
        predialAlCorriente: 'no',
      },
    })
    await call('save', {
      sellerId: elena.id,
      values: {
        ...toForm(contry),
        live: false,
        verified: false,
        ref: 'Captación Contry',
        predialAlCorriente: 'no',
      },
    })
    const report = (await call('duplicates', {})).find((x) => x.sellerId === elena.id)
    await call('resolve', { id: report.id, link: true })
  }
  if (!robles.attention) await call('attention', { id: robles.id }, 'asesor')
  if (!(await call('duplicates', {})).some((r) => r.propertyId === robles.id))
    await call(
      'save',
      {
        values: {
          ...toForm(robles),
          col: 'Monte Verde',
          street: 'Calle Robles',
          price: 975000,
          live: false,
          verified: false,
          ref: 'Segunda captación',
        },
      },
      'asesor2',
    )
  const sofia = await call('task', { kind: 'buy', id: leads[4] })
  if (sofia.status === 'nuevo')
    await call(
      'qualify',
      {
        kind: 'buy',
        id: sofia.id,
        revision: sofia.revision,
        values: {
          town: G,
          col: '',
          price: 2100000,
          rooms: '',
          pay: '',
          status: 'contactado',
          nextDate: '',
          followNote: 'Confirmar forma de pago antes de agendar.',
        },
      },
      'asesor',
    )
  if (sofia.options.find((x) => x.id === linda.id)?.version === 0)
    await call(
      'follow',
      {
        kind: 'buy',
        id: sofia.id,
        property: linda.id,
        version: 0,
        stage: 'Contactado',
        date: '',
        note: 'Confirmar horario con el captador de Linda Vista.',
      },
      'asesor',
    )
  await loadAllies(db)
  console.log('Datos locales preparados')
}

// También permite agregar la red a una sesión local ya iniciada, sin reiniciar la cartera.
export async function loadAllies(db) {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' || db.projectId !== 'demo-viva-fase4')
    throw Error('Solo en emulador')
  const run = createService(db, null, Date.now, true)
  const call = (uid, action, data = {}) =>
    run({
      data: { action, ...data },
      auth: { uid, token: { email_verified: true, auth_time: Date.now() / 1000 } },
    })
  for (const [uid, town, col, price, street, number, ref, rooms] of [
    ['externo', J, M, 995000, 'Nogales', '216', 'CR-21', '2'],
    ['externo2', G, L, 1780000, 'Encinos', '49', 'JP-08', '3'],
  ]) {
    if (!(await call(uid, 'homes')).rows.some((h) => h.ref === ref)) {
      await call(uid, 'save', {
        values: {
          ...answers,
          town,
          col,
          price,
          street,
          number,
          ref,
          rooms,
          type: 'Casa',
          baths: '2',
          payment: [B],
          live: true,
          verified: true,
          photos: [],
          unit: '',
        },
      })
    }
  }
  for (const [uid, name, tel, town, col, price] of [
    ['externo', 'Valeria', '0000000311', G, L, 1900000],
    ['externo2', 'Andrés', '0000000312', J, M, 1000000],
  ]) {
    const token = createHash('sha256')
      .update('red-vc-' + uid)
      .digest('hex')
    const { id } = await call(uid, 'newBuyer', {
      kind: 'buy',
      token,
      values: { name, tel, town, col, price, rooms: '2', pay: B, permission: true },
    })
    if (uid === 'externo2') {
      const row = await call(uid, 'task', { kind: 'buy', id })
      const option = row.options.find((o) => o.price === 995000 && !o.canOpen)
      if (option && !(await call(uid, 'connections')).rows.length)
        await call(uid, 'invite', { id, property: option.id, phone: '0000000702', consent: true })
      if (option && !option.intro) await call(uid, 'introduce', { kind: 'buy', id, property: option.id })
    }
  }
}
