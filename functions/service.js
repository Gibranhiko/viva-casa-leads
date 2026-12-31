import { inviteAdmin, invitePublic, manageInvitation, useInvitation } from './invitations.js'
import { desk, deskCosts } from './desk.js'
import { civil } from './policy.js'
import { screening } from './review.js'
import { caseActions, workflow, reserveAddress, pauseLinked, canWork } from './workflow.js'
import { reconcile } from './maintenance.js'
import { randomUUID } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import {
  cap,
  exact,
  encode,
  resizeJpeg,
  hash,
  ID,
  docKey,
  intake,
  extras,
  cleanHome,
  publicLead,
  zoneKey,
  adminPatch,
  staffRole,
  match,
  own,
  townKey,
  fail,
  requireThat,
  forbid,
} from './policy.js'

const publicActions = ['register', 'extra']
const adminActions = [
  ...inviteAdmin,
  'contacts',
  'contact',
  'update',
  'archive',
  'export',
  'maintenance',
]
const actions = [
  ...publicActions,
  ...invitePublic,
  'localInviteCode',
  ...Object.keys(deskCosts),
  ...adminActions,
  ...caseActions,
  'newBuyer',
  'session',
  'enroll',
  'homes',
  'home',
  'save',
  'pause',
  'pictures',
]
const stamp = () => FieldValue.serverTimestamp()
const ageMs = 24 * 60 * 60 * 1000
const audit = (db, t, who, action, target) =>
  t.create(db.collection('activity').doc(), { actor: who.uid, action, target, at: stamp() })
const lower = (env, n) => {
  let val = Number(process.env[env])
  return Number.isInteger(val) && val >= 0 ? Math.min(val, n) : n
}
const local = new Map()
function gate(key, max, now) {
  const k = hash(key) + Math.floor(now / 60000)
  if (local.size > 4096) local.clear()
  local.set(k, cap(local.get(k) || 0, 1, max))
}
async function reserve(db, now, items) {
  const refs = items.map(([k]) => db.collection('usage').doc(k))
  return db.runTransaction(async (t) => {
    const docs = await t.getAll(...refs)
    docs.forEach((d, i) =>
      t.set(refs[i], {
        n: cap(d.data()?.n || 0, items[i][1], items[i][2]),
        expiresAt: new Date(now + 35 * ageMs),
      }),
    )
  })
}
export function createService(db, bucket, clock = Date.now, localAuth = false, localCode = null) {
  const homes = db.collection('properties')
  const mediaJobs = db.collection('mediaJobs')
  const contactRef = (kind, id) => db.collection(kind === 'buy' ? 'leads' : 'seller-leads').doc(id)
  async function member(req, enroll = false) {
    if (!req.auth?.uid) forbid()
    const record = (await db.collection('staff').doc(ID(req.auth.uid)).get()).data()
    return staffRole(req.auth, record, clock(), !enroll && !localAuth)
  }
  async function pictures(ref, photos, existing, now) {
    requireThat(Array.isArray(photos) && photos.length <= 5)
    requireThat(new Set(photos).size === photos.length, 'Hay fotos duplicadas.')
    const fresh = photos.filter((x) => typeof x === 'string' && x.startsWith('data:'))
    for (const s of photos)
      requireThat(typeof s === 'string' && (existing.includes(s) || s.startsWith('data:')))
    if (!fresh.length) return { paths: photos }
    const day = new Date(now).toISOString().slice(0, 10)
    await reserve(db, now, [
      ['pics-' + day, fresh.length, lower('MAX_PHOTOS_DAY', 100)],
      ['media-' + day.slice(0, 7), fresh.length, lower('MAX_PHOTOS_MONTH', 3000)],
      ['photos-lifetime', fresh.length, lower('MAX_PHOTOS_TOTAL', 14000)],
    ])
    const folder = ref.parent.id === 'properties' ? 'inventory' : 'seller-photos'
    const paths = photos.map((s) =>
      existing.includes(s) ? s : folder + '/' + ref.id + '/' + randomUUID() + '.jpg',
    )
    const job = mediaJobs.doc()
    await job.create({
      target: ref.path,
      paths: paths.filter((p) => !existing.includes(p)),
      after: now + ageMs,
    })
    for (let i = 0; i < paths.length; i++) {
      if (existing.includes(paths[i])) continue
      const bytes = await encode(photos[i])
      await bucket.file(paths[i]).save(bytes, {
        resumable: false,
        metadata: { contentType: 'image/jpeg', cacheControl: 'private, no-store' },
        preconditionOpts: { ifGenerationMatch: 0 },
      })
    }
    return { paths, job }
  }
  function finish(t, ref, { paths, job }, old, now) {
    if (job) t.delete(job)
    const stale = old.filter((p) => !paths.includes(p))
    if (stale.length)
      t.create(mediaJobs.doc(), { target: ref.path, paths: stale, after: now + 7 * ageMs })
  }
  function forMatch(t, ref, d, ms) {
    const r = db.collection('requests').doc(ref.id)
    if (
      !d.consent ||
      ms < clock() - 30 * ageMs ||
      !d.presupuestoMax ||
      d.archived ||
      d.status === 'descartado' ||
      !d.zonasInteres?.length
    ) {
      t.delete(r)
      return
    }
    t.set(r, {
      town: d.zonasInteres[0],
      col: d.coloniaInteres || '',
      price: d.presupuestoMax,
      rooms: d.recamaras || '',
      pay: d.pago || '',
      permission: true,
      confirmedAt: ms,
    })
  }
  function homeView(data, who) {
    if (who.role === 'admin') return data
    const safe = { ...data }
    delete safe.checklist
    delete safe.addressKey
    delete safe.sellerId
    delete safe.relatedSellers
    delete safe.updatedBy
    return { ...safe, hasAddress: !!data.addressKey }
  }
  async function page(q, cursor, collection, who) {
    if (cursor) {
      const last = await collection.doc(ID(cursor)).get()
      if (!last.exists) fail('not-found', 'Actualiza la lista.')
      if (who) own(who, last.data())
      q = q.startAfter(last)
    }
    const rows = (await q.limit(25).get()).docs
    return {
      rows: rows.map((x) => {
        const d = x.data()
        return {
          ...(who ? homeView(d, who) : publicLead(d)),
          id: x.id,
          createdAt: d.createdAt?.toMillis?.() || 0,
        }
      }),
      next: rows.length === 25 ? rows.at(-1).id : null,
    }
  }
  return async function run(req) {
    const now = clock(),
      d = req.data || {},
      act = d.action
    requireThat(actions.includes(act))
    const day = new Date(now).toISOString().slice(0, 10),
      month = day.slice(0, 7)
    const ip = req.rawRequest?.ip || 'unknown'
    if (invitePublic.includes(act) || act === 'localInviteCode') {
      if (act === 'localInviteCode' && (!localAuth || !localCode)) forbid()
      gate('invitation:' + ip, 30, now)
      gate('invitations', 90, now)
      await reserve(db, now, [
        ['invitation-' + day, 1, lower('MAX_INVITE_ACTIONS_DAY', 500)],
        ['invitation-ip-' + day + '-' + hash(ip), 1, 100],
      ])
      return useInvitation(db, req.auth, d, clock, localAuth ? localCode : null)
    }
    const pub = publicActions.includes(act)
    if (pub) {
      if (process.env.PAUSE_INTAKE === 'true')
        fail('unavailable', 'Registro en pausa. Intenta más tarde.')
      gate('public', 60, now)
      gate('public:' + ip, 12, now)
      const id = docKey(d.token)
      requireThat(['sell', 'buy'].includes(d.kind))
      const ref = contactRef(d.kind, id)
      const data =
        act === 'register' ? intake({ ...d.values, kind: d.kind }) : extras(d.values, d.kind === 'sell')
      const before = (await ref.get()).data()
      if (act === 'register' && before) {
        if (before.requestHash !== hash(JSON.stringify(data))) forbid()
        return { ok: true }
      }
      if (act === 'extra' && (!before || before.archived || before.confirmedAt < now - 30 * 60000))
        forbid()
      if (act === 'extra' && before.extraDone) return { ok: true }
      const limits = [
        ['intake-' + day, 1, lower('MAX_INTAKE_ACTIONS_DAY', 240)],
        ['intake-' + month, 1, lower('MAX_INTAKE_ACTIONS_MONTH', 6000)],
        ['origin-' + day + '-' + hash(day + ip), 1, 30],
      ]
      if (act === 'register') limits.push(['contact-' + day + '-' + hash(day + data.whatsapp), 1, 4])
      await reserve(db, now, limits)
      const media =
        act === 'extra' && d.kind === 'sell' ? await pictures(ref, d.values.photos || [], [], now) : null
      return db.runTransaction(async (t) => {
        const prev = (await t.get(ref)).data()
        if (act === 'register') {
          if (prev) {
            if (prev.requestHash !== hash(JSON.stringify(data))) forbid()
            return { ok: true }
          }
          const doc = {
            ...data,
            requestHash: hash(JSON.stringify(data)),
            createdAt: stamp(),
            updatedAt: stamp(),
            confirmedAt: now,
            consentedAt: stamp(),
          }
          if (d.kind === 'sell') {
            const fingerprint = db
              .collection('sellerIntakeKeys')
              .doc(hash([data.whatsapp, data.municipio, zoneKey(data.fraccionamiento)].join('|')))
            const prior = await t.get(fingerprint)
            doc.possibleRepeat = prior.exists
            t.set(fingerprint, { at: stamp() })
          }
          t.create(ref, doc)
          if (d.kind === 'buy') forMatch(t, ref, doc, now)
        } else {
          if (!prev || prev.archived || prev.extraDone || prev.updatedBy || prev.propertyId)
            fail('failed-precondition', 'La solicitud ya fue procesada.')
          if (media) {
            finish(t, ref, media, [], now)
            data.fotoPaths = media.paths
            Object.assign(data, screening({ ...prev, ...data }))
          }
          t.update(ref, {
            ...data,
            extraDone: true,
            revision: FieldValue.increment(1),
            updatedAt: stamp(),
          })
          if (d.kind === 'buy') forMatch(t, ref, { ...prev, ...data }, prev.confirmedAt)
        }
        return { ok: true }
      })
    }
    if (!req.auth?.uid) forbid()
    gate('staff:' + req.auth.uid, 60, now)
    const who = await member(req, act === 'enroll')
    if (act === 'enroll') return { allowed: true }
    if (who.role === 'external') {
      const allowed = [
        ...Object.keys(deskCosts),
        'session',
        'homes',
        'home',
        'pause',
        'save',
        'pictures',
        'attention',
        'cases',
        'task',
        'qualify',
        'follow',
        'newBuyer',
        'introduce',
      ]
      if (
        !allowed.includes(act) ||
        (act === 'pictures' && d.kind !== 'home') ||
        (act === 'save' && d.sellerId) ||
        (caseActions.includes(act) && act !== 'attention' && d.kind !== 'buy')
      )
        forbid()
    }
    if (act === 'session') return who
    if (adminActions.includes(act) && who.role !== 'admin') forbid()
    const isAdmin = who.role === 'admin'
    await reserve(db, now, [
      [
        'work-' + day,
        deskCosts[act] ||
          (['task', 'introduce', 'follow'].includes(act)
            ? 115
            : [
                  'listInvitations',
                  'homes',
                  'contacts',
                  'home',
                  'cases',
                  'duplicates',
                  'roster',
                  'introductions',
                ].includes(act)
              ? 55
              : 8),
        lower('MAX_WORK_UNITS_DAY', 18000),
      ],
      ['member-' + day + '-' + hash(who.uid), 1, lower('MAX_STAFF_ACTIONS_DAY', 350)],
    ])
    if (inviteAdmin.includes(act)) return manageInvitation(db, who, d, clock)
    if (Object.hasOwn(deskCosts, act)) return desk(db, who, d, now)
    if (act === 'newBuyer') {
      requireThat(d.kind === 'buy')
      if (process.env.PAUSE_INTAKE === 'true')
        fail('unavailable', 'Registro en pausa. Intenta más tarde.')
      exact(d, ['action', 'kind', 'token', 'values'])
      exact(d.values, [
        'name',
        'tel',
        'town',
        'col',
        'price',
        'permission',
        'rooms',
        'pay',
        'estadoCivil',
      ])
      const { rooms, pay, ...profile } = d.values
      const data = {
        ...intake({ ...profile, kind: 'buy', source: 'Red de asesores' }),
        ...extras({ rooms, pay }, false),
        consent: { version: 'vc-ally-1', purpose: 'buy', attestedBy: who.uid },
        ...(who.role === 'external' ? { contributedBy: who.uid } : {}),
        assignedTo: who.uid,
        assignedName: who.name,
      }
      requireThat(data.presupuestoMax !== null, 'Indica el presupuesto del comprador.')
      const ref = contactRef('buy', hash('ally:' + who.uid + ':' + docKey(d.token)))
      const requestHash = hash(JSON.stringify(data))
      await reserve(db, now, [
        ['intake-' + day, 1, lower('MAX_INTAKE_ACTIONS_DAY', 240)],
        ['intake-' + month, 1, lower('MAX_INTAKE_ACTIONS_MONTH', 6000)],
        ['contact-' + day + '-' + hash(day + data.whatsapp), 1, 4],
      ])
      return db.runTransaction(async (t) => {
        const before = (await t.get(ref)).data()
        if (before) {
          if (before.requestHash !== requestHash || before.archived) forbid()
          return { id: ref.id }
        }
        t.create(ref, {
          ...data,
          requestHash,
          revision: 0,
          confirmedAt: now,
          consentedAt: stamp(),
          createdAt: stamp(),
          updatedAt: stamp(),
        })
        forMatch(t, ref, data, now)
        audit(db, t, who, 'newBuyer', ref.path)
        return { id: ref.id }
      })
    }
    if (caseActions.includes(act)) return workflow(db, who, d, now, forMatch)
    if (act === 'maintenance') {
      await reserve(db, now, [['maintenance-' + day, 1, 10]])
      await db.collection('activity').add({ actor: who.uid, action: act, at: stamp() })
      return reconcile(db, bucket, now)
    }
    if (act === 'homes') {
      const query = isAdmin ? homes : homes.where('owner', '==', who.uid)
      const [result, pending] = await Promise.all([
        page(query.orderBy('updatedAt', 'desc'), d.cursor, homes, who),
        db
          .collection('collaborations')
          .where('to', '==', who.uid)
          .where('status', '==', 'pending')
          .limit(1)
          .get(),
      ])
      return { ...result, pending: !pending.empty }
    }
    if (act === 'save') {
      const values = cleanHome(d.values)
      const ref = d.id ? homes.doc(ID(d.id)) : homes.doc()
      const prev = d.id ? (await ref.get()).data() : null
      if (d.id) {
        own(who, prev)
        if (prev.version !== d.version) fail('aborted', 'Actualiza la ficha.')
      }
      const pics = await pictures(ref, d.values.photos || [], prev?.photos || [], now)
      const result = await db.runTransaction(async (t) => {
        const current = (await t.get(ref)).data()
        if (d.id) own(who, current)
        if ((current?.version || 0) !== (d.version || 0))
          fail('aborted', 'La ficha cambió. Vuelve a abrirla.')
        const link = await reserveAddress(db, t, ref, who, current, values, d)
        if (link.duplicate) return { duplicate: true }
        const doc = {
          ...values,
          ...link,
          ...(!link.sellerId
            ? {
                estadoCivil: civil(current ? current.estadoCivil : d.estadoCivil),
                checklist: current?.checklist || {},
              }
            : {}),
          ownerName:
            current?.owner === who.uid ? who.name : current?.ownerName || current?.owner || who.name,
          attention: current?.attention || false,
          townKey: townKey(values.town),
          owner: current?.owner || who.uid,
          createdAt: current?.createdAt || stamp(),
          confirmedAt: values.live ? now : 0,
          photos: pics.paths,
          version: (current?.version || 0) + 1,
          updatedAt: stamp(),
          updatedBy: who.uid,
        }
        if (!link.sellerId && doc.estadoCivil === 'divorciado') {
          doc.redFlags = [...new Set([...doc.redFlags, 'estado_civil_divorciado'])]
          if (doc.reviewState === 'Revisada') doc.reviewState = 'Con alertas'
        }
        finish(t, ref, pics, current?.photos || [], now)
        t.set(ref, doc)
        audit(db, t, who, values.live ? 'activate' : 'draft', ref.path)
      })
      return result || { id: ref.id }
    }
    if (act === 'home' || act === 'pause') {
      const ref = homes.doc(ID(d.id))
      const h = (await ref.get()).data()
      own(who, h)
      if (act === 'pause') {
        await db.runTransaction(async (t) => {
          const current = (await t.get(ref)).data()
          own(who, current)
          if (d.version !== current.version) fail('aborted', 'Actualiza la ficha.')
          t.update(ref, {
            live: false,
            paused: true,
            version: current.version + 1,
            updatedBy: who.uid,
            updatedAt: stamp(),
          })
          audit(db, t, who, 'pause', ref.path)
        })
        return { ok: true }
      }
      const found = []
      let partial = false
      if (
        h.live &&
        h.verified &&
        h.addressKey &&
        h.type === 'Casa' &&
        h.confirmedAt >= now - 7 * ageMs
      ) {
        const qs = await db
          .collection('requests')
          .where('town', '==', townKey(h.town))
          .where('price', '>=', h.price)
          .orderBy('price')
          .limit(40)
          .get()
        partial = qs.size === 40
        for (const q of qs.docs) if (match(h, q.data(), now)) found.push(isAdmin ? q.id : null)
      }
      return { ...homeView(h, who), id: ref.id, found, partial }
    }
    if (act === 'pictures') {
      const isHome = d.kind === 'home'

      const ref = isHome ? homes.doc(ID(d.id)) : contactRef('sell', ID(d.id))
      const target = (await ref.get()).data()
      if (isHome) own(who, target)
      else if (!canWork(who, target)) forbid()
      if (!target || target.archived) forbid()
      const paths = (isHome ? target.photos : target.fotoPaths) || []
      const folder = (isHome ? 'inventory/' : 'seller-photos/') + ref.id + '/'
      requireThat(Array.isArray(paths) && paths.length <= 5)
      if (paths.length)
        await reserve(db, now, [['view-' + month, paths.length, lower('MAX_IMAGE_VIEWS_MONTH', 2200)]])
      if (!isHome)
        await db
          .collection('activity')
          .add({ actor: who.uid, action: act, target: ref.path, at: stamp() })
      const images = []
      for (const p of paths) {
        if (
          typeof p !== 'string' ||
          !p.startsWith(folder) ||
          !/^[-\w]+\.jpg$/.test(p.slice(folder.length))
        )
          continue
        try {
          const [bytes] = await bucket.file(p).download({ start: 0, end: 1536 * 1024 })
          if (bytes.length >= 1536 * 1024) continue
          const preview =
            bytes.length > 204800 || /^\d+\.jpg$/.test(p.slice(folder.length))
              ? await resizeJpeg(bytes)
              : bytes
          images.push({ path: p, src: 'data:image/jpeg;base64,' + preview.toString('base64') })
        } catch {
          /* a missing image must not remove the others */
        }
      }
      return images
    }
    requireThat(['sell', 'buy'].includes(d.kind))
    const sell = d.kind === 'sell',
      col = db.collection(sell ? 'seller-leads' : 'leads')
    if (act === 'contacts') {
      await db.collection('activity').add({ actor: who.uid, action: act, target: col.id, at: stamp() })
      const result = await page(col.orderBy('createdAt', 'desc'), d.cursor, col)
      result.rows = result.rows.map((d) =>
        Object.fromEntries(
          [
            'id',
            'createdAt',
            'status',
            'nombre',
            'whatsapp',
            'tipoCredito',
            'zonasInteres',
            'coloniaInteres',
            'presupuestoMax',
            'municipio',
            'fraccionamiento',
            'precioPedido',
            'tipoPropiedad',
            'situacionCredito',
            'urgencia',
            'redFlags',
            'reviewState',
            'assignedName',
            'propertyId',
            'archived',
            'town',
            'pago',
          ].map((k) => [k, d[k] ?? null]),
        ),
      )
      return result
    }
    if (act === 'export') {
      await db.collection('activity').add({ actor: who.uid, action: act, target: col.id, at: stamp() })
      return { ok: true }
    }
    const ref = col.doc(ID(d.id))
    if (act === 'contact') {
      const row = (await ref.get()).data()
      if (!row) fail('not-found', 'No encontrado.')
      await db
        .collection('activity')
        .add({ actor: who.uid, action: 'view', target: ref.path, at: stamp() })
      return { ...publicLead(row), id: ref.id, createdAt: row.createdAt?.toMillis?.() || 0 }
    }
    if (act === 'archive') requireThat(typeof d.archived === 'boolean')
    const changes = act === 'archive' ? { archived: !!d.archived } : adminPatch(d.patch, sell)
    const old = await ref.get()
    if (!old.exists) fail('not-found', 'No encontrado.')
    if (old.data().archived && act !== 'archive') forbid()
    if (sell && act === 'update') Object.assign(changes, screening({ ...old.data(), ...changes }))
    if (!sell && changes.zonasInteres) changes.zonasInteres = changes.zonasInteres.map(townKey)
    const media =
      d.photos && sell && act === 'update'
        ? await pictures(ref, d.photos, old.data().fotoPaths || [], now)
        : null
    await db.runTransaction(async (t) => {
      const snap = await t.get(ref)
      if (!snap.updateTime?.isEqual(old.updateTime)) fail('aborted', 'La ficha cambió.')
      if (sell) await pauseLinked(t, homes, snap.data(), changes, ref.id)
      if (media) {
        changes.fotoPaths = media.paths
        finish(t, ref, media, old.data().fotoPaths || [], now)
      }
      t.update(ref, {
        ...changes,
        revision: FieldValue.increment(1),
        updatedAt: stamp(),
        updatedBy: who.uid,
      })
      if (!sell) forMatch(t, ref, { ...snap.data(), ...changes }, snap.data().confirmedAt || 0)
      audit(db, t, who, act, ref.path)
    })
    return { ok: true }
  }
}
