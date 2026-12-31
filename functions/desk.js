import { FieldValue } from 'firebase-admin/firestore'
import { ID, exact, requireThat, forbid, fail, own, civil, match, hash } from './policy.js'
import { canWork, candidates, alias, areaLabel, pauseLinked } from './workflow.js'
import { screening } from './review.js'
import lists from './requirements.json' with { type: 'json' }

export const deskCosts = {
  file: 8,
  saveFile: 20,
  matches: 290,
  invite: 55,
  connections: 90,
  reply: 12,
  commission: 8,
  users: 55,
  access: 8,
}
const stamp = () => FieldValue.serverTimestamp()
function audit(t, db, who, action, target) {
  t.create(db.collection('activity').doc(), { actor: who.uid, action, target, at: stamp() })
}
function guard(ok) {
  if (!ok) fail('aborted', 'La ficha cambió. Vuelve a abrirla.')
}
async function page(collection, q, cursor, canRead, n) {
  if (cursor) {
    const after = await collection.doc(ID(cursor)).get()
    if (!after.exists || !canRead(after.data())) forbid()
    q = q.startAfter(after)
  }
  const rows = await q.limit(n).get()
  return { docs: rows.docs, next: rows.size === n ? rows.docs.at(-1).id : null }
}

async function file(db, who, d) {
  const save = d.action === 'saveFile',
    buy = d.kind === 'buy'
  exact(d, ['action', 'kind', 'id', ...(save ? ['version', 'estadoCivil', 'joint', 'checklist'] : [])])
  requireThat(['home', 'buy', 'sell'].includes(d.kind))
  const homes = db.collection('properties')
  return db.runTransaction(async (t) => {
    let ref = db
      .collection(buy ? 'leads' : d.kind === 'home' ? 'properties' : 'seller-leads')
      .doc(ID(d.id))
    let row = (await t.get(ref)).data()
    if (d.kind === 'home') {
      own(who, row)
      if (row.sellerId) {
        ref = db.collection('seller-leads').doc(ID(row.sellerId))
        row = (await t.get(ref)).data()
      }
    }
    const standalone = ref.parent.id === 'properties'
    if (!standalone && ((!buy && who.role === 'external') || !canWork(who, row))) forbid()
    const v = standalone ? 'version' : 'revision',
      version = row[v] || 0
    const estadoCivil = civil(save ? d.estadoCivil : row.estadoCivil)
    const fields = {
      ...(buy ? lists.buy : lists.sell),
      ...(estadoCivil === 'casado' ? lists.married : {}),
      ...(buy ? lists.steps : {}),
    }
    if (!save) {
      audit(t, db, who, d.action, ref.path)
      return {
        version,
        estadoCivil,
        title: standalone ? [row.col, row.town].filter(Boolean).join(', ') || 'Propiedad' : row.nombre,
        joint: buy ? row.joint || '' : '',
        checklist: Object.fromEntries(
          Object.entries(row.checklist || {}).filter(([k]) => Object.hasOwn(fields, k)),
        ),
      }
    }
    guard(d.version === version)
    exact(d.checklist, Object.keys(fields))
    requireThat(Object.values(d.checklist).every((v) => ['received', 'na'].includes(v)))
    requireThat(
      (buy ? ['', 'si', 'no'] : ['']).includes(d.joint || '') && typeof d.estadoCivil === 'string',
    )
    const patch = {
      estadoCivil,
      checklist: d.checklist,
      ...(buy ? { joint: d.joint || '' } : {}),
      [v]: version + 1,
      updatedAt: stamp(),
      updatedBy: who.uid,
    }
    if (!buy && estadoCivil !== (row.estadoCivil || '')) {
      if (standalone) {
        // Keep flags from any linked duplicate reports.
        const flags = (row.redFlags || []).filter((x) => x !== 'estado_civil_divorciado')
        if (
          estadoCivil === 'divorciado' ||
          (row.relatedSellers?.length && row.redFlags?.includes('estado_civil_divorciado'))
        )
          flags.push('estado_civil_divorciado')
        patch.redFlags = flags
        if (['Revisada', 'Con alertas'].includes(row.reviewState))
          patch.reviewState = flags.length ? 'Con alertas' : 'Revisada'
      } else {
        Object.assign(patch, screening({ ...row, estadoCivil }))
        await pauseLinked(t, homes, row, patch, ref.id)
      }
    }
    t.update(ref, patch)
    audit(t, db, who, d.action, ref.path)
    return { version: version + 1 }
  })
}

async function matches(db, who, d, now) {
  const admin = who.role === 'admin',
    buyers = db.collection('leads')
  const q = admin ? buyers : buyers.where('assignedTo', '==', who.uid)
  const { docs, next } = await page(
    buyers,
    q.orderBy('createdAt', 'desc'),
    d.cursor,
    (r) => admin || r.assignedTo === who.uid,
    6,
  )
  const recent = admin
    ? []
    : (
        await db
          .collection('collaborations')
          .where('from', '==', who.uid)
          .orderBy('at', 'desc')
          .limit(25)
          .get()
      ).docs
  const sent = new Map(recent.map((s) => [alias(s.get('buyer'), s.get('house')), s.get('status')]))
  const rows = []
  let partial = false
  await Promise.all(
    docs
      .filter((x) => canWork(who, x.data()))
      .map(async (x) => {
        const req = (await db.doc('requests/' + x.id).get()).data()
        if (!req?.permission || req.confirmedAt < now - 30 * 86400000) return
        const found = await candidates(db.collection('properties'), req).get()
        if (found.size === 40) partial = true
        const options = found.docs
          .filter((h) => match(h.data(), req, now))
          .map((h) => {
            const home = h.data(),
              open = admin || home.owner === who.uid
            return {
              id: open ? h.id : alias(x.id, h.id),
              canOpen: open,
              invitation: open ? '' : sent.get(alias(x.id, h.id)) || '',
              col: open ? home.col : areaLabel(home, req),
              price: home.price,
              rooms: home.rooms,
              baths: home.baths,
            }
          })
        if (options.length)
          rows.push({ id: x.id, name: x.get('nombre'), town: x.get('town') || req.town, options })
      }),
  )
  rows.sort((a, b) => a.name.localeCompare(b.name))
  return { rows, next, partial }
}
function workPhone(d, buyer) {
  requireThat(
    d.consent === true &&
      typeof d.phone === 'string' &&
      /^\d{10}$/.test(d.phone) &&
      d.phone !== buyer.whatsapp,
    'Usa tu propio WhatsApp profesional de 10 dígitos.',
  )
  return d.phone
}
function valid(c, [buyer, req, house, from, to], now) {
  return !!(
    from?.active &&
    to?.active &&
    buyer?.assignedTo === c.from &&
    canWork({ role: from.role, uid: c.from }, buyer) &&
    house?.owner === c.to &&
    req &&
    match(house, req, now)
  )
}
const refs = (db, c) =>
  [
    'leads/' + c.buyer,
    'requests/' + c.buyer,
    'properties/' + c.house,
    'staff/' + c.from,
    'staff/' + c.to,
  ].map((k) => db.doc(k))
async function invite(db, who, d, now) {
  exact(d, ['action', 'id', 'property', 'phone', 'consent'])
  return db.runTransaction(async (t) => {
    const id = ID(d.id)
    const [b, r] = await t.getAll(db.doc('leads/' + id), db.doc('requests/' + id))
    if (!canWork(who, b.data()) || b.get('assignedTo') !== who.uid || !r.exists) forbid()
    const results = await t.get(candidates(db.collection('properties'), r.data()))
    const home = results.docs.find((x) => alias(id, x.id) === d.property)
    if (!home || home.get('owner') === who.uid || !match(home.data(), r.data(), now)) forbid()
    const to = ID(home.get('owner')),
      from = who.uid
    const ref = db.doc('collaborations/' + hash(JSON.stringify([id, home.id, from, to])))
    const [last, peer] = await t.getAll(ref, db.doc('staff/' + to))
    requireThat(peer.get('active') === true, 'El asesor no está disponible.')
    if (last.exists) {
      requireThat(['pending', 'accepted'].includes(last.get('status')), 'Esta colaboración ya se cerró.')
      return { id: ref.id }
    }
    t.create(ref, {
      participants: [from, to],
      from,
      to,
      buyer: id,
      house: home.id,
      status: 'pending',
      version: 1,
      at: stamp(),
      sender: workPhone(d, b.data()),
      fee: 'Pendiente',
    })
    audit(t, db, who, d.action, ref.path)
    return { id: ref.id }
  })
}
async function connections(db, who, d, now) {
  const team = !!d.team
  if (team && who.role !== 'admin') forbid()
  const all = db.collection('collaborations')
  const q = team ? all : all.where('participants', 'array-contains', who.uid)
  const { docs, next } = await page(
    all,
    q.orderBy('at', 'desc'),
    d.cursor,
    (c) => team || c.participants.includes(who.uid),
    12,
  )
  const rows = await Promise.all(
    docs.map(async (x) => {
      const c = x.data(),
        sent = who.uid === c.from
      const data = (await db.getAll(...refs(db, c))).map((s) => s.data())
      const [buyer, , h, from, to] = data,
        current = valid(c, data, now)
      const row = {
        id: x.id,
        version: c.version,
        status: c.status,
        current,
        sent,
        zone: h ? areaLabel(h, {}) + ' · $' + Number(h.price).toLocaleString('es-MX') : 'Propiedad',
      }
      if (team)
        return {
          ...row,
          fee: c.fee,
          amount: c.amount ?? null,
          team: [from?.name, to?.name].join(' ↔ '),
          buyer: c.buyer,
          house: c.house,
        }
      if (!current)
        return {
          id: x.id,
          version: c.version,
          status: c.status,
          current,
          sent,
          zone: 'Cruce fuera de vigencia',
        }
      return {
        ...row,
        ...(sent ? { name: buyer.nombre, buyer: c.buyer } : { house: c.house }),
        ...(c.status === 'accepted'
          ? { peer: sent ? to.name : from.name, phone: sent ? c.receiver : c.sender }
          : {}),
      }
    }),
  )
  return { rows, next }
}
async function change(db, who, d, now) {
  const fee = d.action === 'commission'
  exact(d, ['action', 'id', 'version', ...(fee ? ['fee', 'amount'] : ['decision', 'phone', 'consent'])])
  return db.runTransaction(async (t) => {
    const ref = db.doc('collaborations/' + ID(d.id))
    const c = (await t.get(ref)).data()
    if (!c || (fee ? who.role !== 'admin' : !c.participants.includes(who.uid))) forbid()
    guard(d.version === c.version)
    const patch = { version: c.version + 1, at: stamp() }
    if (fee) {
      requireThat(['Pendiente', 'Acordada', 'Cobrada', 'Sin comisión'].includes(d.fee))
      requireThat(
        d.amount == null || (Number.isSafeInteger(d.amount) && d.amount >= 0 && d.amount <= 999999999),
      )
      patch.amount = d.fee === 'Sin comisión' ? null : (d.amount ?? null)
      patch.fee = d.fee
    } else {
      requireThat(['pending', 'accepted'].includes(c.status))
      if (d.decision === 'accept') {
        if (c.to !== who.uid || c.status !== 'pending') forbid()
        const data = (await t.getAll(...refs(db, c))).map((x) => x.data())
        requireThat(valid(c, data, now), 'El cruce ya no está vigente.')
        patch.receiver = workPhone(d, data[0])
        patch.status = 'accepted'
      } else {
        requireThat(d.decision === 'close')
        patch.status = c.status === 'pending' && c.to === who.uid ? 'declined' : 'closed'
        patch.sender = FieldValue.delete()
        patch.receiver = FieldValue.delete()
      }
    }
    t.update(ref, patch)
    audit(t, db, who, fee ? 'commission' : d.decision, ref.path)
    return { ok: true }
  })
}
export async function desk(db, who, d, now) {
  switch (d.action) {
    case 'file':
    case 'saveFile':
      return file(db, who, d)
    case 'matches':
      return matches(db, who, d, now)
    case 'connections':
      return connections(db, who, d, now)
    case 'invite':
      return invite(db, who, d, now)
    case 'commission':
    case 'reply':
      return change(db, who, d, now)
  }
  if (who.role !== 'admin') forbid()
  const staff = db.collection('staff')
  if (d.action === 'users') {
    const { docs, next } = await page(staff, staff, d.cursor, () => true, 50)
    return {
      rows: docs.map((x) => ({
        uid: x.id,
        name: x.get('name'),
        role: x.get('role'),
        active: x.get('active') === true,
      })),
      next,
    }
  }
  exact(d, ['action', 'uid', 'active'])
  requireThat(typeof d.active === 'boolean')
  return db.runTransaction(async (t) => {
    const ref = staff.doc(ID(d.uid)),
      user = await t.get(ref)
    if (!user.exists || d.uid === who.uid || !['advisor', 'external'].includes(user.get('role')))
      forbid()
    guard(user.get('active') !== d.active)
    t.update(ref, { active: d.active, invalidBefore: Math.floor(now / 1000) })
    audit(t, db, who, d.active ? 'resume' : 'suspend', ref.path)
    return { ok: true }
  })
}
