import requirements from './requirements.json' with { type: 'json' }
export const civil = (value) => choice(value ?? '', ['', ...Object.keys(requirements.civil)])
import rules from './review.json' with { type: 'json' }
import { screening, critical, pending } from './review.js'
import { createHash } from 'node:crypto'
import { HttpsError } from 'firebase-functions/v2/https'
import sharp from 'sharp'
export const hash = (x) => createHash('sha256').update(x).digest('hex')
export const fail = (code, message) => {
  throw new HttpsError(code, message)
}
export const requireThat = (ok, msg = 'Revisa los datos del formulario.') => {
  if (!ok) fail('invalid-argument', msg)
}
export const forbid = () => fail('permission-denied', 'Acceso restringido.')
export const norm = (s) =>
  s.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ')
export const text = (s, max = 90, min = 0) => {
  requireThat(
    typeof s === 'string' && s.trim().length >= min && s.length <= max && !/[\u0000-\u001f]/.test(s),
  )
  return s.trim()
}
export const ID = (s) => {
  requireThat(typeof s === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s))
  return s
}
export const exact = (o, keys) => {
  requireThat(
    o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k)),
  )
  return o
}
const choice = (v, choices) => {
  requireThat(choices.includes(v))
  return v
}
export const kinds = ['Casa', 'Departamento', 'Terreno', 'Otro']
const payments = ['Infonavit', 'Banco', 'Contado', 'Otro']
const count = ['1', '2', '3', '4+']
const amount = (v, nullable) => {
  requireThat((nullable && v === null) || (Number.isSafeInteger(v) && v >= 10000 && v <= 999999999))
  return v
}
export const townKey = (s) =>
  new Map([
    ['san pedro garza garcia', 'san_pedro'],
    ['san nicolas de los garza', 'san_nicolas'],
    ['general escobedo', 'escobedo'],
    ['cadereyta jimenez', 'cadereyta'],
  ]).get(norm(s)) || norm(s).replaceAll(' ', '_')
export const docKey = (t) => {
  requireThat(typeof t === 'string' && /^[0-9a-f]{64}$/.test(t))
  return hash('intake:' + t)
}
export function intake(o) {
  exact(o, [
    'kind',
    'town',
    'col',
    'type',
    'price',
    'name',
    'tel',
    'permission',
    'source',
    'estadoCivil',
  ])
  const sell = choice(o.kind, ['buy', 'sell']) === 'sell'
  requireThat(o.permission === true && typeof o.tel === 'string' && /^\d{10}$/.test(o.tel))
  const town = text(o.town, 65, 2),
    col = text(o.col, 90, sell ? 2 : 0),
    price = amount(o.price, true)
  const base = {
    ...(civil(o.estadoCivil) ? { estadoCivil: o.estadoCivil } : {}),
    nombre: text(o.name, 70, 2),
    whatsapp: o.tel,
    status: 'nuevo',
    fuente: text(o.source || 'directo', 80),
    town,
    consent: { version: 'vc-1', purpose: o.kind },
    schema: 2,
  }
  return sell
    ? {
        ...base,
        municipio: townKey(town),
        fraccionamiento: col,
        tipoPropiedad: choice(o.type, kinds),
        precioPedido: price,
        tienePrecio: price !== null,
        redFlags: o.estadoCivil === 'divorciado' ? ['estado_civil_divorciado'] : [],
        reviewState: 'Por revisar',
        fotoPaths: [],
      }
    : {
        ...base,
        zonasInteres: [townKey(town)],
        coloniaInteres: col,
        presupuestoMax: price,
        tipoCredito: 'por_definir',
        tipoInmueble: 'casa',
        caracteristicas: [],
      }
}
export function extras(o, sell) {
  exact(o, sell ? ['rooms', 'photos', ...rules.required] : ['pay', 'rooms'])
  const answers = sell ? reviewFields(o) : {}
  const risk = screening(answers)
  return {
    recamaras: choice(o.rooms || '', ['', ...count]),
    ...(sell
      ? {
          ...answers,
          redFlags: risk.redFlags,
          reviewState: critical(risk.redFlags) ? 'Bloqueada' : 'Por revisar',
        }
      : { pago: choice(o.pay || '', ['', 'Aún no sé', ...payments]) }),
  }
}
export const zoneKey = (s) => norm(s).replace(/[^a-z0-9]/g, '')
export function addressKey(d) {
  const street = zoneKey(
    norm(d.street || '').replace(/^(calle|c\.|avenida|av\.?|privada|priv\.?)\s+/, ''),
  )
  const number = zoneKey(d.number || '').replace(/^0+(?=\d)/, '')
  if (!(d.town && d.col && street && number)) return ''
  return hash(JSON.stringify([townKey(d.town), zoneKey(d.col), street, number, zoneKey(d.unit || '')]))
}
export function reviewFields(o) {
  return Object.fromEntries(
    Object.entries(rules.checks).map(([k, [, opts]]) => {
      const value = o[k] ?? ''
      requireThat(
        value === '' || (Object.hasOwn(opts, value) && typeof value === 'string'),
        'Revisa ' + rules.checks[k][0],
      )
      return [k, value]
    }),
  )
}
export function cleanHome(o) {
  exact(o, [
    'town',
    'col',
    'type',
    'price',
    'rooms',
    'baths',
    'payment',
    'ref',
    'live',
    'verified',
    'photos',
    'street',
    'number',
    'unit',
    ...Object.keys(rules.checks),
  ])
  const live = o.live === true,
    town = text(o.town, 65, live ? 2 : 0),
    col = text(o.col, 90, live ? 2 : 0),
    ref = text(o.ref, 65, live ? 2 : 0)
  const type = choice(o.type, live ? kinds : ['', ...kinds]),
    house = ['Casa', 'Departamento'].includes(type)
  requireThat(typeof o.live === 'boolean' && (!live || o.verified === true))
  requireThat(
    Array.isArray(o.payment) &&
      o.payment.length <= 4 &&
      (!live || o.payment.length > 0) &&
      new Set(o.payment).size === o.payment.length,
  )
  requireThat(town || col || type || o.price)
  const rooms = house ? choice(o.rooms, live ? count : ['', ...count]) : '',
    baths = house ? choice(o.baths, live ? count : ['', ...count]) : ''
  const address = {
    street: text(o.street ?? '', 80, live ? 2 : 0),
    number: text(o.number ?? '', 16, live ? 1 : 0),
    unit: text(o.unit ?? '', 20),
  }
  const key = addressKey({ ...address, town, col })
  const answers = reviewFields(o),
    result = screening(answers)
  if (live) {
    requireThat(
      key && /\d/.test(address.number),
      'Indica la calle y el número exterior para verificar duplicados.',
    )
    requireThat(
      type !== 'Departamento' || zoneKey(address.unit),
      'Agrega el número interior del departamento.',
    )
    requireThat(!pending(answers).length, 'Completa las cuatro verificaciones o guarda un borrador.')
    requireThat(
      !critical(result.redFlags),
      'Hay alertas de titularidad u ocupación. Guarda un borrador hasta aclararlas.',
    )
  }
  return {
    ...address,
    addressKey: key,
    ...answers,
    ...result,
    verified: live,
    town,
    col,
    type,
    ref,
    rooms,
    baths,
    live,
    price: amount(o.price, !live),
    payment: o.payment.map((p) => choice(p, payments)),
    paused: false,
  }
}
export function match(h, q, now) {
  return (
    h.live &&
    h.verified === true &&
    !!h.addressKey &&
    !critical(h.redFlags || []) &&
    !pending(h).length &&
    h.type === 'Casa' &&
    h.confirmedAt >= now - 7 * 86400000 &&
    q.confirmedAt >= now - 30 * 86400000 &&
    q.permission === true &&
    q.town === townKey(h.town) &&
    (!q.col || zoneKey(q.col) === zoneKey(h.col)) &&
    q.price >= h.price &&
    (!q.rooms || parseInt(q.rooms) <= parseInt(h.rooms)) &&
    (!q.pay || q.pay === 'Aún no sé' || h.payment.includes(q.pay))
  )
}
export function staffRole(auth, record, now, requireMfa = true) {
  const t = auth?.token
  if (
    !auth?.uid ||
    !t?.email_verified ||
    record?.active !== true ||
    !['admin', 'advisor', 'external'].includes(record.role) ||
    !t.auth_time ||
    t.auth_time <= (record.invalidBefore || 0) ||
    now / 1000 - t.auth_time > 28800 ||
    (requireMfa && t.firebase?.sign_in_second_factor !== 'totp')
  )
    forbid()
  return { uid: auth.uid, role: record.role, name: record.name || 'Equipo' }
}
export const own = (who, h) => {
  if (!h || (who.role !== 'admin' && who.uid !== h.owner)) forbid()
}
export const cap = (n, add, max) => {
  if (n + add > max)
    fail('resource-exhausted', 'Límite preventivo alcanzado. Intenta más tarde o avisa al equipo.')
  return n + add
}
export const imageBytes = 200 * 1024
export async function encode(s) {
  requireThat(
    typeof s === 'string' && s.length <= 273100 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s),
    'Usa fotos JPEG optimizadas.',
  )
  const b = Buffer.from(s.slice(23), 'base64')
  requireThat(b.length <= imageBytes)
  return resizeJpeg(b)
}
export async function resizeJpeg(b) {
  try {
    const p = sharp(b, { limitInputPixels: 4000000, failOn: 'error' })
    const meta = await p.metadata()
    if (meta.format !== 'jpeg') throw Error()
    const out = await p
      .rotate()
      .resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 77 })
      .toBuffer()
    if (out.length > imageBytes)
      return await sharp(out)
        .resize({ width: 600, height: 600, fit: 'inside' })
        .jpeg({ quality: 63 })
        .toBuffer()
        .then((bytes) => {
          requireThat(bytes.length <= imageBytes)
          return bytes
        })
    return out
  } catch {
    fail('invalid-argument', 'La imagen no es válida o supera 200 KiB.')
  }
}
export function publicLead(d) {
  const copy = { ...d }
  delete copy.requestHash
  delete copy.participantes
  delete copy.nssUrl
  delete copy.nss
  delete copy.nssImageUrl
  if (copy.infonavit) copy.infonavit = { precalificacion: copy.infonavit.precalificacion ?? null }
  return copy
}
export const statuses = {
  buy: ['nuevo', 'contactado', 'calificado', 'descartado'],
  sell: ['nuevo', 'contactado', 'en_proceso', 'cerrado', 'descartado'],
}
export function adminPatch(o, sell) {
  const props = sell
    ? 'municipio fraccionamiento calle cp tipoPropiedad recamaras banos m2Construccion antiguedad condicionFisica ocupacion luzEstado aguaEstado gasEstado predialAlCorriente cuotasCondominio tieneEscrituras numeroDuenos duenosDisponibles situacionCredito cesionInfonvitInteres cancelacionInfonvitRegistrada precioPedido urgencia redFlags'
    : 'edad dependientes domicilioActual situacionLaboral empresa ingresoMensual tipoCredito tipoCreditoDetalle usoInmueble zonasInteres tipoInmueble caracteristicas infonavit.precalificacion banco.bancoPreferencia banco.montoCredito banco.tieneEnganche recursosPropios.presupuesto coloniaInteres presupuestoMax'
  exact(o, ('nombre whatsapp email comentarios estadoCivil status ' + props).split(' '))
  for (const [k, v] of Object.entries(o)) {
    if (k === 'status') choice(v, statuses[sell ? 'sell' : 'buy'])
    else if (k === 'estadoCivil') civil(v)
    else if (k === 'nombre') text(v, 199, 2)
    else if (k === 'whatsapp') requireThat(typeof v === 'string' && /^\d{10}$/.test(v))
    else if (k === 'precioPedido' || k === 'presupuestoMax') amount(v, true)
    else if (k === 'domicilioActual') {
      exact(v, ['municipio', 'fraccionamiento', 'calle', 'cp'])
      Object.values(v).forEach((x) => x === null || text(x, 150))
    } else if (['redFlags', 'zonasInteres', 'caracteristicas'].includes(k))
      requireThat(
        Array.isArray(v) && v.length <= 30 && v.every((x) => typeof x === 'string' && x.length <= 100),
      )
    else
      requireThat(
        v === null ||
          typeof v === 'boolean' ||
          Number.isFinite(v) ||
          (typeof v === 'string' && v.length <= 500),
      )
  }
  return o
}
