import { randomBytes } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import { ID, exact, fail, forbid, hash, requireThat, text } from './policy.js'

export const inviteAdmin = ['createInvitation', 'listInvitations', 'revokeInvitation']
export const invitePublic = ['inspectInvitation', 'acceptInvitation']
const lifetime = 72 * 60 * 60 * 1000
const state = (row, now) => (row.status === 'pending' && row.expiresAt <= now ? 'expired' : row.status)
function emailAddress(input) {
  const email = text(input, 254, 5).toLowerCase()
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Revisa el correo del asesor.')
  return email
}
const reference = (db, token) => {
  requireThat(
    typeof token === 'string' && /^[a-f0-9]{64}$/.test(token),
    'Enlace de invitación inválido.',
  )
  return db.collection('staffInvitations').doc(hash('external:' + token))
}
function audit(t, db, actor, action, target) {
  t.create(db.collection('activity').doc(), { actor, action, target, at: FieldValue.serverTimestamp() })
}
function pending(row, now) {
  if (!row || state(row, now) !== 'pending')
    fail(
      'failed-precondition',
      'Este enlace ya se usó, venció o fue revocado. Pide una nueva invitación a Viva Casa.',
    )
}
export async function manageInvitation(db, who, d, clock) {
  if (who.role !== 'admin') forbid()
  const all = db.collection('staffInvitations')
  if (d.action === 'listInvitations') {
    exact(d, ['action', 'cursor'])
    let query = all.orderBy('createdAt', 'desc')
    if (d.cursor) {
      const last = await all.doc(ID(d.cursor)).get()
      requireThat(last.exists)
      query = query.startAfter(last)
    }
    const page = await query.limit(25).get()
    return {
      rows: page.docs.map((s) => {
        const row = s.data()
        return {
          id: s.id,
          email: row.email,
          status: state(row, clock()),
          expiresAt: row.expiresAt,
          name: row.name || '',
          createdAt: row.createdAt,
          acceptedAt: row.acceptedAt || null,
        }
      }),
      next: page.size === 25 ? page.docs.at(-1).id : null,
    }
  }
  if (d.action === 'revokeInvitation') {
    exact(d, ['action', 'id'])
    const ref = all.doc(ID(d.id))
    return db.runTransaction(async (t) => {
      const row = (await t.get(ref)).data()
      pending(row, clock())
      t.update(ref, { status: 'revoked', revokedAt: clock(), revokedBy: who.uid })
      audit(t, db, who.uid, d.action, ref.path)
      return { ok: true }
    })
  }
  exact(d, ['action', 'email'])
  const email = emailAddress(d.email)
  const index = db.collection('staffInvitationEmails').doc(hash(email))
  const token = randomBytes(32).toString('hex'),
    ref = reference(db, token)
  return db.runTransaction(async (t) => {
    const prior = (await t.get(index)).get('id')
    const previous = prior ? (await t.get(all.doc(prior))).data() : null
    const now = clock(),
      expiresAt = now + lifetime
    if (previous && state(previous, now) === 'pending')
      fail('already-exists', 'Ese correo ya tiene una invitación. Revócala antes de crear otra.')
    if (previous?.status === 'accepted')
      fail('already-exists', 'El asesor ya se registró. Revisa su acceso en Usuarios.')
    t.create(ref, { createdBy: who.uid, createdAt: now, expiresAt, email, status: 'pending' })
    t.set(index, { id: ref.id })
    audit(t, db, who.uid, d.action, ref.path)
    return { id: ref.id, token, expiresAt, email }
  })
}

export async function useInvitation(db, auth, d, clock, localCode) {
  const ref = reference(db, d.token)
  if (d.action === 'inspectInvitation') {
    exact(d, ['action', 'token', 'email'])
    const row = (await ref.get()).data()
    pending(row, clock())
    if (d.email !== undefined)
      requireThat(emailAddress(d.email) === row.email, 'Usa el correo al que Viva Casa te invitó.')
    return { expiresAt: row.expiresAt }
  }
  const u = auth?.token
  if (!auth?.uid || !u?.email || u.firebase?.sign_in_provider !== 'password') forbid()
  const uid = ID(auth.uid),
    email = emailAddress(u.email)
  if (d.action === 'localInviteCode') {
    exact(d, ['action', 'token'])
    if (!localCode || u.email_verified) forbid()
    const row = (await ref.get()).data()
    pending(row, clock())
    if (row.email !== email) forbid()
    return localCode(email)
  }
  exact(d, ['action', 'token', 'name', 'phone'])
  if (!u.email_verified) fail('failed-precondition', 'Verifica tu correo antes de continuar.')
  if (!u.auth_time || clock() / 1000 - u.auth_time > 28800) forbid()
  const name = text(d.name, 70, 2)
  requireThat(
    typeof d.phone === 'string' && /^\d{10}$/.test(d.phone),
    'Revisa los 10 dígitos del WhatsApp.',
  )
  const member = db.collection('staff').doc(uid)
  return db.runTransaction(async (t) => {
    const [inv, user] = await t.getAll(ref, member)
    const row = inv.data(),
      now = clock()
    pending(row, now)
    if (row.email !== email) forbid()
    if (user.exists)
      fail(
        'already-exists',
        'Ya tienes una cuenta de equipo. Consulta a administración para revisar tu acceso.',
      )
    const creator = await t.get(db.collection('staff').doc(row.createdBy))
    if (!creator.get('active') || creator.get('role') !== 'admin') forbid()
    t.create(member, {
      role: 'external',
      active: true,
      name,
      email,
      phone: d.phone,
      createdAt: now,
      invitedBy: row.createdBy,
    })
    t.update(ref, { status: 'accepted', acceptedAt: now, uid, name })
    audit(t, db, uid, d.action, ref.path)
    return { ok: true }
  })
}
