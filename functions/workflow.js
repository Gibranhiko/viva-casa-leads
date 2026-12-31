import { FieldValue } from 'firebase-admin/firestore'
import {
  addressKey,
  ID,
  requireThat,
  fail,
  forbid,
  adminPatch,
  exact,
  text,
  townKey,
  match,
  reviewFields,
  hash,
  zoneKey,
} from './policy.js'
import { screening, critical } from './review.js'
import rules from './review.json' with { type: 'json' }

const stamp = () => FieldValue.serverTimestamp()
const pick = (d, fields) => Object.fromEntries(fields.filter((k) => d[k] != null).map((k) => [k, d[k]]))
const checkKeys = Object.keys(rules.checks)
const base = [
  'estadoCivil',
  'nombre',
  'whatsapp',
  'town',
  'status',
  'assignedTo',
  'assignedName',
  'followNote',
  'followDates',
  'nextDate',
  'revision',
  'confirmedAt',
  'municipio',
  'fraccionamiento',
  'tipoPropiedad',
  'precioPedido',
  'coloniaInteres',
  'presupuestoMax',
  'pago',
  'recamaras',
  'banos',
  'reviewState',
  'redFlags',
  'propertyId',
  'possibleRepeat',
  'archived',
  'zonasInteres',
]
const stage = (date) => {
  requireThat(
    date === '' ||
      (typeof date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date),
  )
  return date
}
export const canWork = (who, row) =>
  !!row &&
  !row.archived &&
  (who.role === 'admin' ||
    (row.assignedTo === who.uid && (who.role !== 'external' || row.contributedBy === who.uid)))
export const caseActions = [
  'cases',
  'task',
  'assign',
  'qualify',
  'follow',
  'duplicates',
  'resolve',
  'attention',
  'roster',
  'introduce',
  'introductions',
  'attendIntro',
]
export const trackKey = (buyer, property) => hash(buyer + '|' + property)
// Un código por comprador y propiedad. No se entrega la clave real del inmueble ajeno.
export const alias = (buyer, property) => 'match_' + hash('match:' + buyer + ':' + property)
export const candidates = (homes, request) =>
  homes
    .where('townKey', '==', request.town)
    .where('live', '==', true)
    .where('price', '<=', request.price)
    .orderBy('price', 'desc')
    .limit(40)
export function areaLabel(home, request) {
  // Nunca devolver observaciones, referencias ni texto de contacto como zona.
  const value = request.col || home.col
  return typeof value === 'string' && /^[\p{L} .'-]{2,65}$/u.test(value) ? value : 'Zona compatible'
}
function writeAudit(t, db, who, action, target, detail = {}) {
  t.create(db.collection('activity').doc(), { actor: who.uid, at: stamp(), action, target, ...detail })
}
export async function workflow(db, who, d, now, forMatch) {
  const admin = who.role === 'admin',
    act = d.action
  const homes = db.collection('properties'),
    reports = db.collection('duplicateReports')
  if (
    ['roster', 'assign', 'duplicates', 'resolve', 'introductions', 'attendIntro'].includes(act) &&
    !admin
  )
    forbid()
  if (act === 'introductions') {
    const pending = await db.collection('followups').where('intro', '==', 'pending').limit(15).get()
    if (pending.empty) return []
    const docs = await db.getAll(
      ...pending.docs.flatMap((r) => [
        db.collection('leads').doc(r.get('buyer')),
        homes.doc(r.get('property')),
        db.collection('requests').doc(r.get('buyer')),
      ]),
    )
    return pending.docs.map((r, i) => {
      const [buyer, home, request] = docs.slice(i * 3, i * 3 + 3).map((x) => x.data())
      const current = !!(
        buyer &&
        !buyer.archived &&
        home &&
        request &&
        match(home, request, now) &&
        buyer.assignedTo === r.get('requester')
      )
      return {
        id: r.id,
        buyer: r.get('buyer'),
        property: r.get('property'),
        current,
        name: buyer && !buyer.archived ? buyer.nombre : 'Registro inactivo',
        requestedBy: r.get('requesterName'),
        owner: home?.ownerName || 'Equipo',
        col: home?.col || '',
        price: home?.price || 0,
      }
    })
  }
  if (act === 'attendIntro') {
    const ref = db.collection('followups').doc(ID(d.id))
    return db.runTransaction(async (t) => {
      const record = (await t.get(ref)).data()
      if (record?.intro !== 'pending') fail('failed-precondition', 'La solicitud ya fue atendida.')
      t.update(ref, { intro: 'attended', handledAt: stamp(), handledBy: who.uid })
      writeAudit(t, db, who, act, ref.path)
      return { ok: true }
    })
  }
  if (act === 'roster') {
    const list = await db.collection('staff').where('active', '==', true).limit(50).get()
    return list.docs
      .filter((x) => ['advisor', 'admin'].includes(x.get('role')))
      .map((x) => ({ uid: x.id, name: x.get('name') || x.id }))
  }
  if (act === 'duplicates') {
    const list = await reports.where('pending', '==', true).limit(25).get()
    return list.docs.map((x) => ({ ...x.data(), id: x.id }))
  }
  if (act === 'resolve') {
    const ref = reports.doc(ID(d.id))
    requireThat(typeof d.link === 'boolean')
    return db.runTransaction(async (t) => {
      const r = (await t.get(ref)).data()
      if (!r?.pending) fail('aborted', 'Este caso ya fue resuelto.')
      const homeRef = homes.doc(r.propertyId)
      const h = (await t.get(homeRef)).data()
      if (d.link) {
        requireThat(h && h.addressKey === r.addressKey, 'La dirección cambió. Revisa la ficha.')
        if (r.sellerId) {
          const sr = db.collection('seller-leads').doc(r.sellerId)
          const seller = (await t.get(sr)).data()
          requireThat(
            seller && !seller.archived && (!seller.propertyId || seller.propertyId === r.propertyId),
            'La captación ya cambió.',
          )
          if (seller.street && seller.number)
            requireThat(
              addressKey({ ...seller, col: seller.fraccionamiento }) === r.addressKey,
              'El domicilio de la captación cambió. Revísalo antes de vincular.',
            )
          const alerts = await linkedStatus(t, db, h, sr.id, seller)
          t.update(sr, {
            propertyId: r.propertyId,
            revision: FieldValue.increment(1),
            updatedAt: stamp(),
          })
          t.update(homeRef, {
            ...alerts,
            attention: true,
            relatedSellers: FieldValue.arrayUnion(r.sellerId),
            live: false,
            paused: true,
            version: FieldValue.increment(1),
            updatedAt: stamp(),
          })
        }
      }
      t.update(ref, { pending: false, linked: d.link, resolvedBy: who.uid, resolvedAt: stamp() })
      writeAudit(t, db, who, 'resolve', ref.path, { linked: d.link })
      return { ok: true }
    })
  }
  if (act === 'attention') {
    const ref = homes.doc(ID(d.id))
    return db.runTransaction(async (t) => {
      const h = (await t.get(ref)).data()
      if (!h || (!admin && h.owner !== who.uid)) forbid()
      t.update(ref, { attention: !admin, updatedAt: stamp() })
      writeAudit(t, db, who, admin ? 'attended' : 'attention', ref.path)
      return { ok: true }
    })
  }
  const sell = d.kind === 'sell'
  requireThat(sell || d.kind === 'buy')
  const col = db.collection(sell ? 'seller-leads' : 'leads')
  if (act === 'cases') {
    let q = admin ? col : col.where('assignedTo', '==', who.uid)
    q = q.orderBy('createdAt', 'desc')
    if (d.cursor) {
      const cursor = await col.doc(ID(d.cursor)).get()
      if (
        !cursor.exists ||
        (!admin && cursor.get('assignedTo') !== who.uid) ||
        (who.role === 'external' && cursor.get('contributedBy') !== who.uid)
      )
        forbid()
      q = q.startAfter(cursor)
    }
    const page = await q.limit(25).get()
    const rows = page.docs
      .filter((x) => canWork(who, x.data()))
      .map((x) => ({
        ...pick(
          x.data(),
          base.filter((k) => admin || k !== 'followDates'),
        ),
        ...(admin
          ? {}
          : {
              followDates: Object.fromEntries(
                Object.values(x.get('followDates') || {}).map((date, i) => [i, date]),
              ),
            }),
        id: x.id,
      }))
    await db.collection('activity').add({ actor: who.uid, action: act, target: col.id, at: stamp() })
    return { rows, next: page.size === 25 ? page.docs.at(-1).id : null }
  }
  const ref = col.doc(ID(d.id))
  if (act === 'task') {
    const row = (await ref.get()).data()
    if (!canWork(who, row)) forbid()
    const item = {
      ...pick(row, [...base, ...checkKeys, 'street', 'number', 'unit', 'calle', 'fotoPaths', 'fuente']),
      id: ref.id,
      revision: row.revision || 0,
      options: [],
      partial: false,
      canEditHome: false,
    }
    if (admin && row.contributedBy) item.externalBuyer = true
    if (!admin) delete item.followDates
    if (sell) {
      if (row.propertyId) {
        const h = (await homes.doc(row.propertyId).get()).data()
        item.canEditHome = !!h && (admin || h.owner === who.uid)
      }
    } else {
      const currentHomes = new Set()
      const request = (await db.collection('requests').doc(ref.id).get()).data()
      if (request && request.confirmedAt >= now - 30 * 86400000) {
        const page = await candidates(homes, request).get()
        item.partial = page.size === 40
        const matching = page.docs.filter((x) => match(x.data(), request, now))
        const tracks = matching.length
          ? await db.getAll(
              ...matching.map((h) => db.collection('followups').doc(trackKey(ref.id, h.id))),
            )
          : []
        item.options = matching.map((h, i) => {
          currentHomes.add(h.id)
          const home = h.data(),
            track = tracks[i].data(),
            open = admin || home.owner === who.uid
          if (!open && who.role === 'external') {
            return {
              id: alias(ref.id, h.id),
              col: areaLabel(home, request),
              canOpen: false,
              ...pick(home, ['price', 'rooms', 'baths', 'payment', 'reviewState']),
              intro: track?.requester === who.uid ? track.intro || '' : '',
            }
          }
          const shared = admin || track?.actor === who.uid
          return {
            ...pick(home, ['price', 'rooms', 'baths', 'payment', 'reviewState']),
            ...(open
              ? { id: h.id, ownerName: home.ownerName || 'Equipo', col: home.col, town: home.town }
              : { id: alias(ref.id, h.id), col: areaLabel(home, request) }),
            canOpen: open,
            intro: track?.requester === who.uid || admin ? track?.intro || '' : '',
            stage: track?.stage || rules.stages[0],
            date: shared ? track?.date || '' : '',
            note: shared ? track?.note || '' : '',
            version: track?.version || 0,
          }
        })
      } else item.inactive = true
      const history = await db.collection('followups').where('buyer', '==', ref.id).limit(25).get()
      item.history = history.docs
        .filter((x) => !currentHomes.has(x.get('property')))
        .filter((x) => x.get('stage') && (admin || x.get('actor') === who.uid))
        .map((x) =>
          admin
            ? pick(x.data(), ['stage', 'date', 'note', 'zone', 'property'])
            : {
                ...pick(x.data(), ['stage', 'date', 'note']),
                zone: 'Casa',
                property: alias(ref.id, x.get('property')),
              },
        )
    }
    await db
      .collection('activity')
      .add({ actor: who.uid, action: 'task', target: ref.path, at: stamp() })
    return item
  }
  return db.runTransaction(async (t) => {
    const row = (await t.get(ref)).data()
    if (!canWork(who, row)) forbid()
    if (act === 'follow' || act === 'introduce') {
      requireThat(!sell)
      const intro = act === 'introduce'
      if (intro) exact(d, ['action', 'id', 'kind', 'property'])
      else requireThat(rules.stages.includes(d.stage))
      const request = (await t.get(db.collection('requests').doc(ref.id))).data()
      const key = ID(d.property)
      let home = homes.doc(key)
      if (!admin && /^match_[a-f0-9]{64}$/.test(key)) {
        if (!request) forbid()
        const page = await t.get(candidates(homes, request))
        const matched = page.docs.find((h) => alias(ref.id, h.id) === key)
        if (!matched) fail('failed-precondition', 'Esta coincidencia ya no está vigente.')
        home = matched.ref
      }
      const track = db.collection('followups').doc(trackKey(ref.id, home.id))
      const [h, last] = await t.getAll(home, track)
      const peer = !admin && h.get('owner') !== who.uid
      if (peer && (key !== alias(ref.id, home.id) || (!intro && who.role === 'external'))) forbid()
      requireThat(
        request && h.exists && match(h.data(), request, now),
        'Esta coincidencia ya no está vigente.',
      )
      if (intro) {
        if (!peer) forbid()
        if (last.get('requester') === who.uid && last.get('intro')) return { intro: last.get('intro') }
        t.set(
          track,
          {
            buyer: ref.id,
            property: home.id,
            requester: who.uid,
            requesterName: who.name,
            intro: 'pending',
            requestedAt: stamp(),
          },
          { merge: true },
        )
        writeAudit(t, db, who, act, track.path)
        return { intro: 'pending' }
      }
      if ((last.get('version') || 0) !== d.version)
        fail('aborted', 'Ya cambió el seguimiento. Actualiza la ficha.')
      const date = stage(d.date)
      requireThat(d.stage !== 'Visita agendada' || date, 'Elige la fecha de la visita.')
      t.set(
        track,
        {
          buyer: ref.id,
          property: home.id,
          zone: h.get('col') + ', ' + h.get('town'),
          stage: d.stage,
          date,
          note: text(d.note, 300),
          version: d.version + 1,
          actor: who.uid,
          at: stamp(),
        },
        { merge: true },
      )
      const dates = { ...row.followDates }
      if (date && !['Cerrado', 'Descartado'].includes(d.stage)) dates[home.id] = date
      else delete dates[home.id]
      t.update(ref, { followDates: dates, updatedAt: stamp() })
      writeAudit(t, db, who, act, track.path, { stage: d.stage, date })
      return { ok: true }
    }
    if ((row.revision || 0) !== d.revision)
      fail('aborted', 'La ficha cambió. Actualiza antes de guardar.')
    const patch = { revision: d.revision + 1, updatedAt: stamp() }
    if (act === 'assign') {
      requireThat(!row.contributedBy, 'La cartera externa permanece con su captador.')
      let assignee = null
      if (d.uid) {
        assignee = (await t.get(db.collection('staff').doc(ID(d.uid)))).data()
        requireThat(assignee?.active === true && ['advisor', 'admin'].includes(assignee.role))
      }
      Object.assign(patch, { assignedTo: d.uid || null, assignedName: assignee?.name || d.uid || '' })
      writeAudit(t, db, who, act, ref.path, { from: row.assignedTo || null, to: patch.assignedTo })
    } else {
      const input = d.values
      exact(input, [
        'town',
        'col',
        'price',
        'rooms',
        'status',
        'nextDate',
        'followNote',
        ...(sell ? ['type', 'baths', 'street', 'number', 'unit', ...checkKeys] : ['pay', 'reconfirm']),
      ])
      const town = text(input.town, 65, 2),
        colName = text(input.col, 90, sell ? 2 : 0)
      requireThat(['', '1', '2', '3', '4+'].includes(input.rooms))
      Object.assign(
        patch,
        adminPatch(
          { status: input.status, [sell ? 'precioPedido' : 'presupuestoMax']: input.price },
          sell,
        ),
        {
          town,
          recamaras: input.rooms,
          nextDate: stage(input.nextDate),
          followNote: text(input.followNote, 500),
          updatedBy: who.uid,
        },
      )
      if (sell) {
        requireThat(
          ['Casa', 'Departamento', 'Terreno', 'Otro'].includes(input.type) &&
            ['', '1', '2', '3', '4+'].includes(input.baths),
        )
        Object.assign(
          patch,
          {
            fraccionamiento: colName,
            municipio: townKey(town),
            banos: input.baths,
            tipoPropiedad: input.type,
            street: text(input.street, 80),
            number: text(input.number, 16),
            unit: text(input.unit, 20),
            tienePrecio: input.price !== null,
          },
          reviewFields(input),
        )
        Object.assign(patch, screening({ ...row, ...patch }))
        if (row.propertyId) await pauseLinked(t, homes, row, patch, ref.id)
      } else {
        requireThat(['', 'Infonavit', 'Banco', 'Contado', 'Otro', 'Aún no sé'].includes(input.pay))
        Object.assign(patch, {
          pago: input.pay,
          coloniaInteres: colName,
          zonasInteres: [townKey(town), ...(row.zonasInteres || []).slice(1)],
        })
        if (input.reconfirm === true) {
          requireThat(
            !!row.consent,
            'Este registro histórico requiere una solicitud nueva con consentimiento.',
          )
          patch.confirmedAt = now
        }
        forMatch(t, ref, { ...row, ...patch }, patch.confirmedAt || row.confirmedAt || 0)
      }
      writeAudit(t, db, who, act, ref.path, { reconfirmed: !!patch.confirmedAt })
    }
    t.update(ref, patch)
    return { ok: true }
  })
}
// Se calculan dentro de la misma transacción que pausa o vincula el inmueble.
async function linkedStatus(t, db, h, id, changed) {
  const others = [...new Set([h.sellerId, ...(h.relatedSellers || [])].filter((x) => x && x !== id))]
  requireThat(others.length < 8, 'Hay varias captaciones. Revisa los vínculos existentes.')
  const refs = others.map((key) => db.collection('seller-leads').doc(ID(key)))
  const rows = refs.length ? await t.getAll(...refs) : []
  const flags = [
    ...new Set([h, changed, ...rows.map((r) => r.data() || {})].flatMap((d) => screening(d).redFlags)),
  ]
  return {
    redFlags: flags,
    reviewState: critical(flags) ? 'Bloqueada' : flags.length ? 'Con alertas' : 'Por revisar',
  }
}
export async function pauseLinked(t, homes, row, patch, id) {
  const relevant = [
    ...checkKeys,
    'redFlags',
    'archived',
    'precioPedido',
    'street',
    'number',
    'unit',
    'municipio',
    'fraccionamiento',
    'recamaras',
    'banos',
    'tipoPropiedad',
    'calle',
  ]
  if (
    !row.propertyId ||
    (!relevant.some(
      (k) => k in patch && JSON.stringify(patch[k] ?? '') !== JSON.stringify(row[k] ?? ''),
    ) &&
      !['cerrado', 'descartado'].includes(patch.status))
  )
    return
  const ref = homes.doc(row.propertyId),
    h = (await t.get(ref)).data()
  if (h)
    t.update(ref, {
      ...(await linkedStatus(t, homes.firestore, h, id, { ...row, ...patch })),
      live: false,
      paused: true,
      version: FieldValue.increment(1),
      updatedAt: stamp(),
      attention: true,
    })
}
export async function reserveAddress(db, t, ref, who, current, values, d) {
  const sellerId = current?.sellerId || d.sellerId || ''
  const related = current?.relatedSellers || []
  const sellers = [...new Set([sellerId, ...related].filter(Boolean))]
  requireThat(sellers.length <= 8, 'Revisa las captaciones vinculadas.')
  const sources = sellers.length
    ? await t.getAll(...sellers.map((id) => db.collection('seller-leads').doc(ID(id))))
    : []
  const primary = sellerId ? sources[0]?.data() : null
  if (sellerId && !current?.sellerId) {
    if (!canWork(who, primary)) forbid()
    requireThat(
      !primary.propertyId || primary.propertyId === ref.id,
      'La solicitud ya está vinculada a una propiedad.',
    )
  }
  if (values.live) {
    for (const s of sources) {
      const row = s.data()
      requireThat(
        row &&
          !row.archived &&
          !['descartado', 'cerrado'].includes(row.status) &&
          !critical(screening(row).redFlags),
        'Hay una captación vinculada con problemas pendientes. Revisa el expediente.',
      )
      if (row.street && row.number)
        requireThat(
          townKey(row.town) === townKey(values.town) &&
            zoneKey(row.fraccionamiento) === zoneKey(values.col),
          'Revisa el municipio y colonia del vendedor.',
        )
    }
  }
  const keys = db.collection('propertyKeys')
  const key = values.addressKey,
    old = current?.addressKey
  if (old && key !== old && related.length)
    fail('failed-precondition', 'Verifica las captaciones vinculadas antes de cambiar el domicilio.')
  if (old && key !== old && !key) fail('failed-precondition', 'Conserva la dirección de la propiedad.')
  const keyDoc = key ? keys.doc(key) : null
  const found = keyDoc ? (await t.get(keyDoc)).get('id') : null
  if (found && found !== ref.id) {
    const target = (await t.get(db.collection('properties').doc(found))).data()
    const report = db
      .collection('duplicateReports')
      .doc(hash([key, who.uid, sellerId, values.ref].join('|')))
    t.set(report, {
      addressKey: key,
      propertyId: found,
      owner: target?.ownerName || 'Equipo',
      sellerId: current?.sellerId ? '' : sellerId,
      actor: who.uid,
      reportedBy: who.name,
      ref: values.ref,
      price: values.price,
      zone: values.col + ', ' + values.town,
      address: [values.street, values.number, values.unit].join(' '),
      pending: true,
      at: stamp(),
    })
    writeAudit(t, db, who, 'duplicate', report.path)
    return { duplicate: true }
  }
  if (old && old !== key) {
    const oldRef = keys.doc(old)
    if ((await t.get(oldRef)).get('id') === ref.id) t.delete(oldRef)
  }
  if (keyDoc) t.set(keyDoc, { id: ref.id })
  if (sellerId && (!current?.sellerId || canWork(who, primary))) {
    const patch = { propertyId: ref.id, revision: FieldValue.increment(1), updatedAt: stamp() }
    if (values.live) {
      if (primary.street && primary.number)
        requireThat(
          addressKey({
            town: primary.town,
            col: primary.fraccionamiento,
            street: primary.street,
            number: primary.number,
            unit: primary.unit,
          }) === key,
          'La dirección difiere de la captación. Verifícala en la ficha del propietario.',
        )
      Object.assign(patch, {
        town: values.town,
        municipio: townKey(values.town),
        fraccionamiento: values.col,
        street: values.street,
        number: values.number,
        unit: values.unit,
        precioPedido: values.price,
        tienePrecio: true,
        recamaras: values.rooms,
        banos: values.baths,
        tipoPropiedad: values.type,
      })
      for (const k of checkKeys) if (values[k] && !primary[k]) patch[k] = values[k]
      Object.assign(patch, screening({ ...primary, ...patch }))
    }
    t.update(sources[0].ref, patch)
  }
  const flags = [
    ...new Set([
      ...values.redFlags,
      ...sources.flatMap((s) => (s.exists ? screening(s.data()).redFlags : [])),
    ]),
  ]
  return {
    sellerId,
    relatedSellers: related,
    redFlags: flags,
    reviewState: critical(flags)
      ? 'Bloqueada'
      : values.reviewState === 'Revisada' && flags.length
        ? 'Con alertas'
        : values.reviewState,
  }
}
