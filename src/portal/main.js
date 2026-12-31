import requirements from '../../functions/requirements.json'
import rules from '../../functions/review.json'
import './portal.css'
import { api, session, login, recover, verify, logout, privacy, local } from '../lib/api'
import { compress } from '../lib/photos'
import logo from '../assets/imagotipo.png?inline'
import illustration from './illustration.svg?raw'
import icons from './icons.json'

let member = null,
  challenge = '',
  cursor = null,
  invited = false,
  token = '',
  busy = false
const source =
  ['utm_source', 'utm_campaign', 'utm_content', 'grupo', 'anuncio']
    .map((k) => new URLSearchParams(location.search).get(k))
    .filter(Boolean)
    .map((x) => x.replace(/[^\p{L}\d _.-]/gu, '').slice(0, 32))
    .join(' / ')
    .slice(0, 80) || 'directo'
const $ = (id) => document.getElementById(id),
  ic = (n) => icons[n] || '',
  esc = (s) =>
    String(s ?? '').replace(
      /[<>&"']/g,
      (x) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[x],
    ),
  money = (n) => '$' + Number(n).toLocaleString('es-MX'),
  phone = (s) => {
    if (!/^\+?[0-9()\s.-]+$/.test(s.trim())) return ''
    let n = s.replace(/\D/g, '')
    if (n.length === 12 && n.startsWith('52')) return n.slice(2)
    return n.length === 10 && !s.includes('+') ? n : ''
  },
  fmt = (s) => s.replace(/(..)(....)(....)/, '$1 $2 $3')
const towns = [
    'Juárez',
    'Guadalupe',
    'Apodaca',
    'Monterrey',
    'Pesquería',
    'García',
    'General Escobedo',
    'San Nicolás de los Garza',
    'Santa Catarina',
    'Cadereyta Jiménez',
    'San Pedro Garza García',
    'Otro municipio',
  ],
  cols = {
    Juárez: [
      'Mirador de San Antonio',
      'Santa Isabel',
      'Monteverde',
      'Valle Real',
      'La Ciudadela',
      'Colinas de San Juan',
    ],
    Pesquería: ['Valle de Santa María'],
    Guadalupe: ['Tamaulipas'],
  },
  types = ['Casa', 'Departamento', 'Terreno', 'Otro'],
  ways = ['Infonavit', 'Banco', 'Contado', 'Otro'],
  num = ['1', '2', '3', '4+']
const draft = () => ({
  street: '',
  number: '',
  unit: '',
  ...Object.fromEntries(Object.keys(rules.checks).map((k) => [k, ''])),
  town: '',
  other: '',
  col: '',
  price: '',
  unknown: false,
  type: '',
  rooms: '',
  baths: '',
  photos: [],
  payment: [],
  verified: false,
  ref: '',
})
let state = 'home',
  role = '',
  cur = {},
  homes = [],
  active = -1
const town = (d) => (d.town === 'Otro municipio' ? d.other.trim() : d.town),
  zone = (d) => [d.col.trim(), town(d)].filter(Boolean).join(', '),
  price = (d) =>
    d.unknown
      ? d === cur && role === 'sell'
        ? 'Solicita valoración'
        : 'Por definir'
      : d.price
        ? money(d.price) + ' MXN'
        : 'Sin precio'
const btn = (go, text, cls = 'primary') =>
    `<button type="button" class="${cls}" data-go="${go}">${text}</button>`,
  next = (s = 'Continuar') => `<button type="submit" class="primary">${s} ${ic('ArrowRight')}</button>`,
  err = (k) => `<p role="alert" class="alert" id="err-${k}"></p>`,
  field = (k, t, attrs = '', value = cur[k]) =>
    `<div class="field"><label for="${k}">${t}</label><input id="${k}" name="${k}" value="${esc(value)}" ${attrs} aria-describedby="err-${k}">${err(k)}</div>`,
  ck = (k, t) =>
    `<label class="ck"><input type="checkbox" id="${k}" name="${k}" ${cur[k] ? 'checked' : ''} aria-describedby="err-${k}">${t}</label>${err(k)}`
function chips(k, title, values) {
  return `<fieldset id="group-${k}"><legend>${title}</legend><div class="row">${values.map((v) => `<button type="button" data-k="${k}" data-val="${v}" class="chip" aria-pressed="${Array.isArray(cur[k]) ? cur[k].includes(v) : cur[k] === v}" aria-describedby="err-${k}">${v}</button>`).join('')}</div>${err(k)}</fieldset>`
}
const heading = (s, p = '') => `<h1 tabindex="-1">${s}</h1>${p ? `<p class="intro">${p}</p>` : ''}`,
  topNav = (back, title = '') =>
    `<div class="topline">${btn(back, ic('ArrowLeft') + ' Volver', '')}<b>${title}</b></div>`,
  step = (n, back, mode) =>
    topNav(back, mode + ' · ' + n + ' de 2') +
    `<div class="bars"><i class="on"></i><i class="${n === 2 ? 'on' : ''}"></i></div>`
const area = (optional = false) =>
  `<div class="field"><label for="town">Municipio</label><select id="town" name="town" aria-describedby="err-town"><option value="">Elige un municipio</option>${towns.map((v) => `<option ${cur.town === v ? 'selected' : ''}>${v}</option>`).join('')}</select>${err('town')}</div><div id="otherField" ${cur.town === 'Otro municipio' ? '' : 'hidden'}>${field('other', '¿Qué municipio?', 'maxlength="65"')}</div>${field('col', 'Colonia o fraccionamiento' + (optional ? ' <span>(opcional)</span>' : ''), 'list="cols" autocomplete="off" maxlength="90" placeholder="' + (optional ? 'Cualquier colonia' : 'Ej. Monteverde') + '"')}<datalist id="cols">${options()}</datalist>`
const options = () => (cols[cur.town] || []).map((v) => `<option value="${v}"></option>`).join('')
function amount() {
  const buy = role === 'buy'
  return `<div class="field"><label for="price">${buy ? '¿Hasta cuánto pagarías?' : 'Precio de venta'}</label><div class="money" id="money" ${cur.unknown ? 'hidden' : ''}><span>$</span><input id="price" name="price" inputmode="numeric" autocomplete="off" placeholder="Ej. 800,000" value="${cur.price ? Number(cur.price).toLocaleString('es-MX') : ''}" aria-describedby="err-price" maxlength="15"><span>MXN</span></div>${err('price')}${role === 'agent' ? '' : ck('unknown', buy ? 'Aún no sé mi presupuesto' : 'Quiero que me ayuden a calcularlo')}</div>`
}
const summary = () =>
  `<div class="box"><div class="between"><div><b>${esc(zone(cur))}</b><p>${role === 'buy' ? 'Compra' : esc(cur.type)} · ${price(cur)}</p></div>${btn('first', 'Editar', 'textbtn')}</div></div>`
const photoRow = () =>
  `<div class="field"><div class="between"><b>Fotos de la propiedad</b><span class="hint">${cur.photos.length} de 5</span></div><p class="hint">JPG, PNG o WebP de hasta 15 MB. Las reducimos a 200 KiB. Evita personas y documentos.</p><div class="photoRow">${cur.photos.map((s, i) => `<div class="photo"><img src="${esc(cur.previews?.[s] || s)}" alt="Foto ${i + 1}"><button type="button" aria-label="Quitar foto ${i + 1}" data-rm="${i}">${ic('Trash2')}</button></div>`).join('')}</div>${cur.photos.length < 5 ? btn('files', ic('Camera') + ' Elegir fotos', 'secondary') + `<input id="files" type="file" hidden multiple accept="image/jpeg,image/png,image/webp">` : ''}${err('photos')}</div>`
const action = (go, icon, h, p, m = '') =>
  btn(
    go,
    `<span class="tile ${m}">${ic(icon)}</span><span><b>${h}</b><small>${p}</small></span><span class="arrow">${ic('ArrowRight')}</span>`,
    'option',
  )

$('root').innerHTML = `
<div class="screen" id="screen"><header class="head"><button class="brand" data-go="home" aria-label="Viva Casa, inicio"><img alt="" src="${logo}"><b>Viva<span>Casa</span></b></button><div class="tags" id="account">${btn('help', ic('CircleHelp') + ' Ayuda', 'help')}</div></header>
<div class="shell" id="shell"><template id="welcome"><aside class="left" aria-hidden="true"><div class="story"><p>${ic('MapPin')} Monterrey y área metropolitana</p><h2>Tu casa en<br>Nuevo León.</h2></div>${illustration}</aside></template>
<main class="main" id="page"></main></div>
<footer class="note">${ic('ShieldCheck')} Viva Casa · Agencia inmobiliaria</footer></div>
<dialog id="guide" aria-labelledby="guideTitle"><div class="between"><h2 id="guideTitle">${'Cómo funciona'}</h2><button type="button" class="x" aria-label="Cerrar" data-go="close">${ic('X')}</button></div>
${`<p class="sp">Para comprar, elige tu zona y presupuesto. Para vender, indica dónde está tu propiedad y su precio, o pide una valoración. Puedes agregar más detalles después del registro.</p><p class="sp">Solo pedimos tu nombre y WhatsApp para contactarte. Evita incluir datos bancarios, identificaciones o documentos.</p>`}</dialog>`
function notice(message) {
  const el = $('notice')
  if (el) {
    el.textContent = message
    el.scrollIntoView({ block: 'nearest' })
  }
}
async function perform(fn) {
  if (busy) return
  busy = true
  const form = $('form')
  form?.setAttribute('aria-busy', 'true')
  if (form) form.querySelectorAll('button[type=submit]').forEach((x) => (x.disabled = true))
  try {
    await fn()
  } catch (e) {
    const msg = String(e.code || '').startsWith('auth/')
      ? 'Revisa el código o vuelve a iniciar sesión.'
      : e.message
    notice(
      !msg || msg.includes('Firebase') || msg === 'internal'
        ? 'No se pudo completar. Revisa tu conexión e intenta de nuevo.'
        : msg,
    )
  } finally {
    busy = false
    if (form) {
      form.removeAttribute('aria-busy')
      form.querySelectorAll('button[type=submit]').forEach((x) => (x.disabled = false))
    }
  }
}
function civilSelect(label) {
  return (
    '<div class="field"><label for="estadoCivil">' +
    label +
    '</label><select name="estadoCivil" id="estadoCivil"><option value="">Por confirmar</option>' +
    Object.entries(requirements.civil)
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (cur.estadoCivil === k ? 'selected' : '') +
          '>' +
          v +
          '</option>',
      )
      .join('') +
    '</select></div>'
  )
}
function client() {
  let buy = role === 'buy',
    what = buy ? 'Compra' : 'Venta'
  if (state === 'first')
    return (
      step(1, 'home', what) +
      heading(
        buy ? '¿Dónde buscas casa?' : '¿Dónde está tu propiedad?',
        buy ? 'Te avisamos cuando haya opciones en tu zona.' : 'Con la colonia basta para empezar.',
      ) +
      area(buy) +
      (!buy ? chips('type', 'Tipo de propiedad', types) : '') +
      amount() +
      next()
    )
  if (state === 'contact')
    return (
      step(2, 'first', what) +
      heading('¿Cómo te contactamos?') +
      summary() +
      field('name', 'Nombre', 'autocomplete="given-name" placeholder="Tu nombre" maxlength="70"') +
      field(
        'tel',
        'WhatsApp de México',
        'type="tel" autocomplete="tel" placeholder="81 0000 0000" maxlength="32"',
      ) +
      `<p class="hint" id="formatted" aria-live="polite"></p>` +
      civilSelect('Estado civil (opcional)') +
      ck(
        'ok',
        'Acepto recibir ' +
          (buy ? 'opciones de compra' : 'asesoría de venta') +
          ' de Viva Casa por WhatsApp.',
      ) +
      (privacy
        ? '<a class="textbtn" href="' +
          esc(privacy) +
          '" target="_blank" rel="noopener noreferrer">' +
          (local ? 'Uso de tus datos' : 'Aviso de privacidad') +
          '</a>'
        : '<p role="alert">Registro en pausa hasta publicar el aviso de privacidad.</p>') +
      next(buy ? 'Quiero recibir opciones' : 'Solicitar asesoría')
    )
  if (state === 'extra')
    return (
      topNav('done', 'Opcional') +
      heading(
        buy ? 'Afina tu búsqueda' : 'Agrega detalles',
        buy ? 'Con esto podemos filtrar mejor las opciones.' : 'Tu solicitud ya quedó registrada.',
      ) +
      (buy
        ? chips('pay', '¿Cómo comprarías?', ways.concat('Aún no sé')) +
          chips('rooms', 'Recámaras mínimas', num)
        : photoRow() +
          reviewFields(true) +
          (cur.type === 'Casa' || cur.type === 'Departamento' ? chips('rooms', 'Recámaras', num) : '')) +
      next('Guardar detalles') +
      btn('done', 'Omitir', 'textbtn block')
    )
  return (
    `<div class="success">${ic('Check')}</div><p class="accent">${'Registro recibido'}</p>` +
    heading(
      buy ? '¡Búsqueda lista!' : '¡Solicitud lista!',
      buy
        ? 'Un asesor revisará las opciones y te avisará por WhatsApp si hay alguna compatible.'
        : 'Un asesor te escribirá para confirmar los datos antes de ofrecer la propiedad.',
    ) +
    `<div class="box"><b>${esc(zone(cur))}</b><p>${price(cur)} · +52 ${fmt(phone(cur.tel))}</p><p>${[cur.pay, cur.rooms ? cur.rooms + ' rec.' : '', cur.photos.length ? cur.photos.length + (cur.photos.length === 1 ? ' foto' : ' fotos') : ''].filter(Boolean).join(' · ')}</p></div>` +
    (cur.extraDone
      ? ''
      : btn('extra', buy ? 'Afinar búsqueda (opcional)' : 'Fotos y detalles (opcional)', 'secondary')) +
    btn('home', 'Volver al inicio', 'textbtn block')
  )
}

const normalize = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
function card(d, i) {
  const status = d.live ? 'Disponible' : d.paused ? 'En pausa' : 'Borrador'
  const review = d.reviewState || 'Por revisar'
  return btn(
    'show' + i,
    '<span class="listingInfo"><span class="between"><strong>' +
      esc(d.col || town(d) || 'Sin ubicación') +
      '</strong><span class="status ' +
      (d.live ? 'available' : '') +
      '">' +
      status +
      '</span></span>' +
      '<small>' +
      esc([d.col && town(d), d.type, d.rooms && d.rooms + ' rec.'].filter(Boolean).join(' · ')) +
      '</small>' +
      '<span class="between"><b>' +
      price(d) +
      '</b>' +
      ic('ChevronRight') +
      '</span>' +
      '<span class="review ' +
      (review === 'Revisada' ? '' : 'warning') +
      '">' +
      esc(review) +
      (d.attention ? ' · Seguimiento pendiente' : '') +
      '</span>' +
      (member.role === 'admin' ? '<small>' + esc(d.ownerName || d.owner) + '</small>' : '') +
      '</span>',
    'listing',
  )
}
let homeFilter = null
function filterHomes() {
  homeFilter = [$('findHome').value, $('homeStatus').value]
  const term = normalize($('findHome').value),
    status = $('homeStatus').value
  const cards = homes
    .map((h, i) => {
      const match =
        status === 'live'
          ? h.live
          : status === 'paused'
            ? !h.live
            : status === 'attention'
              ? h.attention
              : status === 'review'
                ? h.reviewState !== 'Revisada'
                : true
      return match && normalize([zone(h), h.street, h.ownerName, h.type].join(' ')).includes(term)
        ? card(h, i)
        : ''
    })
    .join('')
  $('listings').innerHTML = cards || '<p>Sin coincidencias en las fichas cargadas.</p>'
}
function inventoryPage() {
  const admin = member.role === 'admin'
  const available = homes.filter((h) => h.live).length
  return (
    '<nav class="teamlinks" aria-label="Equipo"><a href="/asesores" aria-current="page">Casas</a><a href="/equipo?tipo=buy">Compras</a><a href="/equipo?tipo=cruces">Cruces</a><a href="/equipo?tipo=documentos">Expedientes</a></nav>' +
    (member.role !== 'external'
      ? '<div class="office"><a href="/equipo?tipo=sell">Vendedores</a>' +
        (admin
          ? '<a href="/equipo?tipo=usuarios">Usuarios</a><a href="/equipo?tipo=cruces&tab=equipo">Comisiones</a><a href="/equipo?tipo=duplicados">Duplicados</a><a href="/admin">Panel</a>'
          : '') +
        '</div>'
      : '') +
    (invited
      ? '<a class="invitation" href="/equipo?tipo=cruces&tab=contactos">Tienes una invitación para colaborar ' +
        ic('ChevronRight') +
        '</a>'
      : '') +
    '<div class="listTitle"><div>' +
    heading(admin ? 'Inventario del equipo' : 'Mis propiedades') +
    '<p>' +
    available +
    (available === 1 ? ' disponible · ' : ' disponibles · ') +
    (homes.length - available) +
    ' en pausa o borrador' +
    (cursor ? ' · Lista parcial' : '') +
    '</p></div>' +
    btn('new', ic('Plus') + ' Registrar propiedad') +
    '</div>' +
    (homes.length
      ? '<div class="tools"><input id="findHome" type="search" placeholder="Buscar colonia, municipio o calle" aria-label="Buscar propiedad"><select id="homeStatus" aria-label="Filtrar propiedades"><option value="">Todas las fichas</option><option value="live">Disponibles</option><option value="paused">Pausas y borradores</option><option value="review">Con alertas o por revisar</option><option value="attention">Seguimiento pendiente</option></select></div><div id="listings" aria-live="polite"></div>'
      : '<div class="empty">' +
        ic('HousePlus') +
        '<h3>Registra tu primera casa</h3><p>Guárdala en borrador mientras confirmas los datos.</p></div>') +
    (cursor ? btn('more', 'Cargar más', 'secondary') : '') +
    '<div class="box"><b>Disponibilidad por 7 días</b><p>Reconfirma cada casa desde Editar. Los cruces consideran búsquedas de los últimos 30 días con presupuesto definido.</p></div>' +
    (admin
      ? '<details><summary>Mantenimiento</summary>' +
        btn('maintenance', 'Depurar temporales vencidos', 'textbtn') +
        '</details>'
      : '')
  )
}
function reviewFields(publicForm = false) {
  const fieldFor = (k) => {
    const [label, options] = rules.checks[k]
    const choices = Object.entries(options)
      .map(
        ([v, t]) =>
          '<option value="' + v + '" ' + (cur[k] === v ? 'selected' : '') + '>' + t + '</option>',
      )
      .join('')
    return (
      '<div class="field"><label for="' +
      k +
      '">' +
      label +
      '</label><select id="' +
      k +
      '" name="' +
      k +
      '" aria-describedby="err-' +
      k +
      '"><option value="">Por revisar</option>' +
      choices +
      '</select>' +
      err(k) +
      '</div>'
    )
  }
  const optional = Object.keys(rules.checks).filter((k) => !rules.required.includes(k))
  return (
    '<fieldset class="checklist"><legend>' +
    (publicForm ? 'Sobre tu propiedad' : 'Revisión de la casa') +
    '</legend><p class="hint">' +
    (publicForm
      ? 'Responde solo lo que sepas.'
      : 'Confirma estos cuatro puntos para activar o guarda un borrador.') +
    '</p>' +
    rules.required.map(fieldFor).join('') +
    (publicForm
      ? ''
      : '<details id="optionalChecks" ' +
        (cur.expandChecks ? 'open' : '') +
        '><summary>Estado físico y servicios (opcional)</summary>' +
        optional.map(fieldFor).join('') +
        '</details>') +
    '</fieldset>'
  )
}
let routed = false
async function openTeamRoute() {
  if (routed) return
  routed = true
  const params = new URLSearchParams(location.search)
  const home = params.get('casa'),
    seller = params.get('vendedor')
  if (home) return view(home)
  if (!seller) return
  const row = await api('task', { id: seller, kind: 'sell' })
  if (row.propertyId) {
    if (row.canEditHome) return view(row.propertyId)
    return notice('La propiedad ya está vinculada. Consulta a administración.')
  }
  const locationName = row.town || row.municipio || ''
  cur = {
    ...draft(),
    sellerId: seller,
    town: towns.includes(locationName) ? locationName : 'Otro municipio',
    other: locationName,
    col: row.fraccionamiento || '',
    street: row.street || row.calle || '',
    number: row.number || '',
    unit: row.unit || '',
    type: types.includes(row.tipoPropiedad) ? row.tipoPropiedad : 'Casa',
    rooms: row.recamaras || '',
    baths: row.banos || '',
    price: row.precioPedido || '',
    ref: 'Venta ' + seller.slice(0, 7).toUpperCase(),
    ...Object.fromEntries(Object.keys(rules.checks).map((k) => [k, row[k] || ''])),
  }
  if (row.fotoPaths?.length) {
    try {
      cur.photos = (await api('pictures', { kind: 'sell', id: seller })).map((p) => p.src)
    } catch {
      cur.photos = []
    }
  }
  active = -1
  render('property')
  if (row.fotoPaths?.length && !cur.photos.length)
    notice('No se recuperaron las fotos. La ficha original se conserva.')
}
function team() {
  if (state === 'team')
    return (
      topNav('home', 'Equipo Viva Casa') +
      heading('Acceso de asesores', 'Usa la cuenta que te asignó Viva Casa.') +
      (field('email', 'Correo', 'type="email" autocomplete="username"') +
        field('password', 'Contraseña', 'type="password" autocomplete="current-password"', '') +
        next('Entrar') +
        btn('recover', 'Olvidé mi contraseña', 'textbtn block') +
        '<p class="hint">Si perdiste tu autenticador, contacta a administración de Viva Casa.</p>')
    )
  if (state === 'recover')
    return (
      topNav('team', 'Acceso') +
      heading('Recuperar contraseña', 'Escribe el correo que usas en Viva Casa.') +
      field('email', 'Correo', 'type="email" autocomplete="email"') +
      next('Enviar enlace')
    )
  if (state === 'recovered')
    return (
      topNav('team', 'Acceso') +
      heading(
        'Revisa tu correo',
        'Si tu cuenta está registrada, recibirás un enlace para cambiar tu contraseña. Revisa también el correo no deseado.',
      ) +
      btn('team', 'Volver al acceso')
    )
  if (state === 'code')
    return (
      topNav('team', 'Equipo Viva Casa') +
      heading(
        challenge ? 'Configura tu autenticador' : 'Verifica tu acceso',
        'Ingresa el código de seis dígitos de tu app de autenticación.',
      ) +
      (challenge
        ? `<div class="box">Agrega esta clave privada a tu app. No la compartas.<p class="secret">${esc(challenge)}</p></div>`
        : '') +
      field('code', 'Código', 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"', '') +
      next('Verificar')
    )
  if (state === 'inventory') return inventoryPage()
  if (state === 'quick')
    return (
      topNav('inventory', 'Casas') +
      heading('Registrar propiedad', 'Al activarla aparecerá en los cruces.') +
      area() +
      amount() +
      chips('rooms', 'Recámaras (opcional)', num) +
      civilSelect('Estado civil del vendedor') +
      '<details class="more" ' +
      (cur.expandPhotos ? 'open' : '') +
      '><summary>Fotos y tipo de propiedad</summary>' +
      chips('type', 'Tipo de propiedad', types) +
      photoRow() +
      '</details>' +
      next('Guardar borrador') +
      btn('property', 'Completar y activar ahora', 'textbtn block')
    )
  if (state === 'property')
    return (
      step(1, active < 0 && !cur.sellerId ? 'quick' : 'inventory', 'Ficha') +
      heading(active < 0 ? 'Registrar propiedad' : 'Editar propiedad') +
      (cur.sellerId ? '<p class="hint">Captación vinculada a una solicitud de venta.</p>' : '') +
      '<div class="propertyGrid"><div>' +
      area() +
      '</div><div>' +
      field('street', 'Calle', 'maxlength="80" placeholder="Solo la calle"') +
      '<div class="numberfields">' +
      field('number', 'Exterior', 'maxlength="16"') +
      field('unit', 'Interior (si aplica)', 'maxlength="20"') +
      '</div></div>' +
      chips('type', 'Tipo de propiedad', types) +
      amount() +
      '</div>' +
      next() +
      btn('draft', 'Guardar borrador', 'textbtn block') +
      err('draft')
    )
  if (state === 'details')
    return (
      step(2, 'property', 'Ficha') +
      heading('Detalles de la propiedad') +
      `<div class="box"><b>${esc(zone(cur))}</b><p>${price(cur)} · ${esc(cur.type)}</p></div>` +
      '<div class="propertyGrid"><div>' +
      (cur.type === 'Casa' || cur.type === 'Departamento'
        ? chips('rooms', 'Recámaras', num) + chips('baths', 'Baños', num)
        : '') +
      chips('payment', 'Pagos aceptados · elige uno o varios', ways) +
      field(
        'ref',
        'Referencia del propietario o aliado',
        'placeholder="Ej. Cliente VC-14" maxlength="65"',
      ) +
      photoRow() +
      '</div><div>' +
      reviewFields() +
      '</div></div>' +
      ck(
        'verified',
        'Confirmé disponibilidad, permiso para ofrecer la propiedad y condiciones de comisión.',
      ) +
      next('Activar en mi inventario') +
      btn('draft', 'Guardar borrador', 'textbtn block') +
      err('draft')
    )
  const d = homes[active],
    found = d.found
  return (
    topNav('inventory', 'Inventario') +
    `<p class="accent">${d.live ? 'Disponible' : d.paused ? 'En pausa' : 'Borrador'}</p>` +
    heading(
      esc(zone(d) || 'Propiedad sin ubicación'),
      esc(
        [
          d.type,
          price(d),
          d.rooms ? d.rooms + ' rec.' : '',
          d.baths ? d.baths + (d.baths === '1' ? ' baño' : ' baños') : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    ) +
    '<a class="networkLink" href="/equipo?tipo=documentos&kind=home&id=' +
    encodeURIComponent(d.id) +
    '">Expediente del vendedor ' +
    ic('ChevronRight') +
    '</a>' +
    '<p class="hint">Captó ' +
    esc(d.ownerName || d.owner) +
    ' · ' +
    esc(d.street) +
    ' ' +
    esc(d.number) +
    ' ' +
    esc(d.unit) +
    '</p><p class="accent">' +
    esc(d.reviewState || 'Por revisar') +
    '</p>' +
    (d.redFlags || []).map((k) => '<p class="warnline">' + esc(rules.labels[k] || k) + '</p>').join('') +
    (member.role === 'admin'
      ? [d.sellerId, ...(d.relatedSellers || [])]
          .filter(Boolean)
          .map(
            (id) =>
              '<a class="textbtn" href="/equipo?tipo=sell&id=' +
              encodeURIComponent(id) +
              '">Ver propietario vinculado</a>',
          )
          .join('')
      : '') +
    `<p class="hint">${esc(d.payment.join(' · '))} ${d.ref ? ' · ' + esc(d.ref) : ''}</p>
 <div class="photoRow">${d.photos.map((p, i) => (d.previews[p] ? `<div class="photo"><img src="${esc(d.previews[p])}" alt="Foto ${i + 1}"></div>` : '')).join('')}</div>
 ${d.photos.length > Object.keys(d.previews).length ? '<p>Hay fotos sin vista previa. Se conservan al editar.</p>' : ''}
 <div class="box"><h3>${d.live ? (found.length === 1 ? '1 búsqueda compatible' : found.length + ' búsquedas compatibles') : 'Cruces en pausa'}</h3>
 <p>${!d.live ? 'Verifica y activa para buscar coincidencias.' : d.type !== 'Casa' ? 'Por ahora se cruzan únicamente casas.' : found.length ? 'En Cruces puedes revisar las invitaciones de otros asesores.' : 'Aún no hay búsquedas que coincidan.'}</p>
 ${d.partial ? '<p>Resultado parcial entre las primeras 40 búsquedas por presupuesto.</p>' : ''}
 ${member.role === 'admin' ? found.map((id, i) => `<a class="textbtn" href="/equipo?tipo=buy&id=${encodeURIComponent(id)}">Revisar compra ${i + 1}</a>`).join('') : ''}</div>` +
    (d.attention
      ? member.role === 'admin'
        ? btn('attention', 'Marcar solicitud atendida', 'secondary')
        : '<p>Seguimiento solicitado a Viva Casa</p>'
      : member.role !== 'admin' && found.length
        ? btn('attention', 'Pedir seguimiento a Viva Casa', 'secondary')
        : '') +
    btn('edit', ic('Pencil') + ' ' + (d.live ? 'Editar ficha' : 'Completar y activar')) +
    (d.live ? btn('pause', 'Pausar propiedad', 'secondary') : '') +
    btn('inventory', member.role === 'admin' ? 'Ver inventario' : 'Ver mis propiedades', 'textbtn block')
  )
}
function layout(s) {
  const work = member && ['inventory', 'quick', 'property', 'details', 'view'].includes(s)
  $('screen').className =
    'screen ' +
    (s === 'inventory'
      ? 'workspace'
      : s === 'details' || s === 'property'
        ? 'editor'
        : s === 'home'
          ? ''
          : 'focused')
  $('shell').classList.toggle('flow', s !== 'home')
  $('shell').querySelector('.left')?.remove()
  if (s === 'home') {
    $('shell').prepend($('welcome').content.cloneNode(true))
    fit()
  }
  const brand = document.querySelector('.brand')
  brand.dataset.go = work ? 'inventory' : 'home'
  brand.setAttribute('aria-label', work ? 'Viva Casa, inventario' : 'Viva Casa, inicio')
  $('account').innerHTML = work
    ? '<span>' + esc(member.name) + '</span>' + btn('logout', 'Salir', 'textbtn')
    : btn('help', ic('CircleHelp') + ' Ayuda', 'help')
}
function render(s = state, focus = true) {
  state = s
  layout(s)
  let html =
    s === 'home'
      ? heading('¿Qué quieres hacer?', 'Cuéntanos qué necesitas en dos pasos.') +
        action('buy', 'House', 'Quiero comprar', 'Avísenme si hay casas en mi zona.') +
        action('sell', 'Tag', 'Quiero vender', 'Necesito ayuda para vender mi propiedad.', 'mint') +
        `<div class="team">${btn('team', ic('BriefcaseBusiness') + ' Acceso para asesores ' + ic('ChevronRight'), '')}</div>`
      : role === 'agent'
        ? team()
        : client()
  $('page').innerHTML =
    `<form id="form" class="form-${state}" novalidate>${html}<div id="notice" role="alert"></div></form>`
  $('form').onsubmit = (e) => {
    e.preventDefault()
    perform(proceed)
  }
  if ($('findHome')) {
    $('findHome').oninput = filterHomes
    $('homeStatus').onchange = filterHomes
    filterHomes()
  }
  if (s === 'contact') pretty()
  if (focus) {
    window.scrollTo(0, 0)
    $('page').querySelector('h1').focus({ preventScroll: true })
  }
}
function pretty() {
  let n = phone(cur.tel || '')
  $('formatted').textContent = n
    ? 'Revisa tu número · +52 ' + fmt(n)
    : 'Aceptamos 10 dígitos o el número con +52.'
}
function showerr(k, t) {
  let p = $('err-' + k)
  if (!p) return
  const node = $(k) || $('group-' + k)?.querySelector('button')
  p.textContent = t
  if (node) node.setAttribute('aria-invalid', t ? 'true' : 'false')
}
function checkFields(fields) {
  let fail = ''
  for (let [k, ok, t] of fields) {
    if (!ok && !fail) fail = k
    showerr(k, ok ? '' : t)
  }
  if (fail) {
    let target = $(fail) || $('group-' + fail)?.querySelector('button')
    target?.focus()
    target?.scrollIntoView({ block: 'center' })
    return false
  }
  return true
}
function unpack(h) {
  const expired =
    h.live &&
    (!h.verified || !(h.addressKey || h.hasAddress) || h.confirmedAt < Date.now() - 7 * 86400000)
  const custom = h.town && !towns.includes(h.town)
  return {
    ...draft(),
    ...h,
    town: custom ? 'Otro municipio' : h.town,
    other: custom ? h.town : '',
    paused: expired || h.paused,
    live: h.live && !expired,
    previews: {},
  }
}
async function inventory(more = false) {
  if (!member) member = await api('session', {})
  const previous = homeFilter
  const page = await api('homes', { cursor: more ? cursor : null })
  homes = (more ? homes : []).concat(page.rows.map(unpack))
  invited = page.pending
  cursor = page.next
  cur = {}
  active = -1
  render('inventory', !more)
  if (previous && $('findHome')) {
    $('findHome').value = previous[0] || ''
    $('homeStatus').value = previous[1] || ''
    filterHomes()
  }
  await openTeamRoute()
}
async function view(id) {
  const h = unpack(await api('home', { id }))
  if (h.photos.length) {
    try {
      const pictures = await api('pictures', { kind: 'home', id })
      h.previews = Object.fromEntries(pictures.map((p) => [p.path, p.src]))
    } catch {
      h.previews = {}
    }
  }
  active = homes.findIndex((d) => d.id === id)
  if (active < 0) active = homes.length
  homes[active] = h
  cur = {}
  render('view')
}
async function save(live) {
  const { type, col, rooms, baths, ref, payment, verified, photos } = cur
  if (cur.price && (cur.price < 10000 || cur.price > 999999999))
    return notice('Revisa el precio completo en pesos.')
  const data = {
    values: {
      town: town(cur),
      street: cur.street,
      number: cur.number,
      unit: cur.unit,
      ...Object.fromEntries(Object.keys(rules.checks).map((k) => [k, cur[k] || ''])),
      type,
      col,
      rooms,
      baths,
      ref,
      payment,
      verified,
      photos,
      price: cur.price || null,
      live,
    },
  }
  if (cur.id) Object.assign(data, { id: cur.id, version: cur.version })
  if (!cur.id && !cur.sellerId) data.estadoCivil = cur.estadoCivil || ''
  if (cur.sellerId) data.sellerId = cur.sellerId
  const { id, duplicate } = await api('save', data)
  if (duplicate)
    return notice(
      'Ya existe una propiedad en esa dirección. Guardamos el reporte para que administración revise la captación. Verifica el interior si es otra unidad.',
    )
  if (location.pathname === '/asesores')
    history.replaceState(null, '', '/asesores?casa=' + encodeURIComponent(id))
  try {
    await view(id)
  } catch {
    render('inventory')
    notice('Ficha guardada. Vuelve a cargar el inventario para consultarla.')
  }
}
async function proceed() {
  if (state === 'recover') {
    const email = $('email').value.trim()
    if (!email || !$('email').checkValidity()) return showerr('email', 'Escribe un correo válido.')
    await recover(email)
    cur = {}
    return render('recovered')
  }
  if (state === 'quick') {
    if (
      !checkFields([
        ['town', cur.town, 'Elige un municipio.'],
        ['other', cur.town !== 'Otro municipio' || town(cur).length >= 2, 'Escribe el municipio.'],
        ['col', cur.col.trim().length >= 2, 'Escribe la colonia.'],
        ['price', cur.price >= 10000 && cur.price <= 999999999, 'Revisa el precio en pesos.'],
      ])
    )
      return
    return save(false)
  }
  if (state === 'team') {
    const email = $('email').value.trim(),
      password = $('password').value
    cur = {}
    $('password').value = ''
    challenge = await login(email, password)
    if (local) {
      member = await session()
      return inventory()
    }
    render('code')
    return
  }
  if (state === 'code') {
    member = await verify($('code').value.trim())
    challenge = ''
    cur = {}
    if (!member) {
      render('team')
      notice('Autenticador configurado. Inicia sesión de nuevo.')
      return
    }
    return inventory()
  }
  if (state === 'first' || state === 'property') {
    if (
      !checkFields([
        ['town', cur.town, 'Elige un municipio.'],
        [
          'other',
          cur.town !== 'Otro municipio' || cur.other.trim().length >= 2,
          'Escribe el municipio.',
        ],
        ['col', role === 'buy' || cur.col.trim().length >= 2, 'Escribe la colonia.'],
        [
          'street',
          role !== 'agent' || cur.street?.trim().length >= 2,
          'Agrega la calle para comprobar duplicados.',
        ],
        ['number', role !== 'agent' || /\d/.test(cur.number), 'Escribe el número exterior.'],
        [
          'unit',
          role !== 'agent' || cur.type !== 'Departamento' || cur.unit?.trim(),
          'Indica el departamento o interior.',
        ],
        ['type', role === 'buy' || cur.type, 'Elige el tipo de propiedad.'],
        [
          'price',
          cur.unknown || (cur.price >= 10000 && cur.price <= 999999999),
          'Escribe el precio completo en pesos. Por ejemplo, 770,000.',
        ],
      ])
    )
      return
    render(state === 'first' ? 'contact' : 'details')
  } else if (state === 'contact') {
    if (
      !checkFields([
        ['name', cur.name?.trim().length >= 2, 'Escribe tu nombre.'],
        ['tel', phone(cur.tel || ''), 'Revisa el número. Usa 10 dígitos, con o sin +52.'],
        ['ok', cur.ok, 'Confirma que aceptas el contacto por WhatsApp.'],
      ])
    )
      return
    const values = {
      town: town(cur),
      col: cur.col,
      price: cur.unknown ? null : cur.price,
      name: cur.name,
      tel: phone(cur.tel),
      permission: cur.ok,
      estadoCivil: cur.estadoCivil || '',
      source,
      ...(role === 'sell' ? { type: cur.type } : {}),
    }
    await api('register', { kind: role, token, values })
    render('done')
  } else if (state === 'extra') {
    await api('extra', {
      kind: role,
      token,
      values: {
        rooms: cur.rooms,
        ...(role === 'sell'
          ? { photos: cur.photos, ...Object.fromEntries(rules.required.map((k) => [k, cur[k] || ''])) }
          : { pay: cur.pay || '' }),
      },
    })
    cur.extraDone = true
    extraTarget = null
    render('done')
  } else if (state === 'details') {
    let req = ['Casa', 'Departamento'].includes(cur.type)
    if (
      checkFields([
        ['rooms', !req || cur.rooms, 'Selecciona las recámaras.'],
        ['baths', !req || cur.baths, 'Selecciona los baños.'],
        ['payment', cur.payment.length, 'Indica al menos una forma de pago.'],
        ['ref', cur.ref.trim().length >= 2, 'Escribe una referencia para identificar la captación.'],
        ...rules.required.map((k) => [
          k,
          cur[k] && cur[k] !== 'no_se',
          'Confirma este punto o guarda un borrador.',
        ]),
        ['verified', cur.verified, 'Verifica estos datos o guarda un borrador.'],
      ])
    )
      return save(true)
  }
}
let extraTarget = null
async function go(v) {
  if (v === 'guide' || v === 'help') return $('guide').showModal()
  if (v === 'close') return $('guide').close()

  if (v === 'home') {
    if (state === 'code' || member) await logout()
    if (location.pathname !== '/') history.replaceState(null, '', '/')
    member = null
    challenge = ''
    cur = {}
    homeFilter = null
    routed = false
    homes = []
    active = -1
    extraTarget = null
    role = ''
    return render('home')
  }
  if (v === 'buy' || v === 'sell') {
    role = v
    cur = draft()
    token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('')
    return render('first')
  }
  if (v === 'logout') {
    return go('home')
  }
  if (v === 'team') {
    if (state === 'code') await logout()
    role = 'agent'
    cur = {}
    extraTarget = null
    challenge = ''
    try {
      member = await session()
    } catch {
      await logout()
      member = null
    }
    if (member) return inventory()
    return render('team')
  }
  if (v === 'maintenance') {
    if (
      !confirm(
        '¿Revisar un lote de cargas huérfanas y registros temporales vencidos? Se conservan las fichas y las fotos en uso.',
      )
    )
      return
    const r = await api('maintenance', {})
    notice('Se retiraron ' + r.cleaned + ' fotos sin uso y ' + r.expired + ' registros temporales.')
    return
  }
  if (v === 'inventory' || v === 'more') {
    if (location.search && location.pathname === '/asesores') history.replaceState(null, '', '/asesores')
    return inventory(v === 'more')
  }
  if (v === 'extra') {
    extraTarget = cur
    cur = { ...cur, photos: [...cur.photos] }
  }
  if (v === 'done' && state === 'extra') cur = extraTarget
  if (v === 'new') {
    homeFilter = null
    cur = draft()
    active = -1
    cur.type = 'Casa'
    return render('quick')
  }
  if (v === 'draft') {
    if (!town(cur) && !cur.col.trim() && !cur.type && !cur.price)
      return showerr('draft', 'Agrega un dato para guardar el borrador.')
    return save(false)
  }
  if (v.startsWith('show')) {
    return view(homes[Number(v.slice(4))].id)
  }
  if (v === 'attention') {
    const { id } = homes[active]
    await api('attention', { id })
    return view(id)
  }
  if (v === 'pause') {
    const { id, version } = homes[active]
    await api('pause', { id, version })
    return view(id)
  }
  if (v === 'edit') {
    let d = homes[active]
    cur = { ...d, photos: [...d.photos], payment: [...d.payment], verified: false }
    return render('property')
  }
  render(v)
}
function redrawPhotos() {
  const y = window.scrollY
  cur.expandPhotos = document.querySelector('.form-quick details')?.open
  cur.expandChecks = $('optionalChecks')?.open
  render(state, false)
  window.scrollTo(0, y)
  document.querySelector('[data-go="files"],[data-rm]')?.focus({ preventScroll: true })
}
document.addEventListener('click', (e) => {
  let b = e.target.closest('button')
  if (!b) return
  let { go: v, k, val, rm } = b.dataset
  if (busy) return
  if (v === 'files') return $('files').click()
  if (v) return perform(() => go(v))
  if (rm != null) {
    cur.photos.splice(Number(rm), 1)
    return redrawPhotos()
  }
  if (k) {
    let arr = Array.isArray(cur[k])
    cur[k] = arr
      ? cur[k].includes(val)
        ? cur[k].filter((a) => a !== val)
        : cur[k].concat(val)
      : cur[k] === val
        ? ''
        : val
    showerr(k, '')
    $('group-' + k)
      .querySelectorAll('button')
      .forEach((n) =>
        n.setAttribute(
          'aria-pressed',
          String(arr ? cur[k].includes(n.dataset.val) : cur[k] === n.dataset.val),
        ),
      )
  }
})
document.addEventListener('input', (e) => {
  let a = e.target,
    k = a.name
  if (!k || ['files', 'password', 'code'].includes(k)) return
  showerr(k, '')
  cur[k] = a.type === 'checkbox' ? a.checked : a.value
  if (k === 'town') {
    $('otherField').hidden = a.value !== 'Otro municipio'
    $('cols').innerHTML = options()
    if (cur.col && Object.values(cols).flat().includes(cur.col) && !cols[cur.town]?.includes(cur.col))
      cur.col = $('col').value = ''
  }
  if (k === 'tel') pretty()
  if (k === 'unknown') {
    $('money').hidden = a.checked
    showerr('price', '')
  }
  if (k === 'price') {
    let val = a.value.trim(),
      raw = val.replace(/[,$\s]/g, '')
    if (
      !/^\d{0,11}$/.test(raw) ||
      (/,\d{1,2}$/.test(val) && !e.inputType?.includes('delete') && e.inputType === 'insertFromPaste')
    ) {
      cur.price = ''
      showerr('price', 'Usa pesos completos sin decimales.')
      return
    }
    let before = a.value.slice(0, a.selectionStart).replace(/\D/g, '').length
    cur.price = raw ? Number(raw) : ''
    a.value = raw ? Number(raw).toLocaleString('es-MX') : ''
    let n = 0
    while (before > 0 && n < a.value.length) {
      if (/\d/.test(a.value[n])) before--
      n++
    }
    a.setSelectionRange(n, n)
  }
})
document.addEventListener('change', (e) => {
  if (e.target.id !== 'files') return
  const files = Array.from(e.target.files)
  perform(async () => {
    let warn = ''
    for (const file of files) {
      if (cur.photos.length >= 5) {
        warn = 'El máximo es de cinco fotos.'
        break
      }
      try {
        const jpeg = await compress(file)
        if (cur.photos.includes(jpeg)) {
          warn = 'Esa foto ya está en la lista.'
          continue
        }
        cur.photos.push(jpeg)
      } catch {
        warn = 'Elige un JPG, PNG o WebP válido de hasta 15 MB.'
      }
    }
    redrawPhotos()
    showerr('photos', warn)
  })
})
function fit() {
  if (!$('art')) return
  let sm = matchMedia('(max-width:820px)').matches
  $('art').setAttribute('viewBox', sm ? '0 241 600 440' : '0 0 600 720')
  $('art').setAttribute('preserveAspectRatio', 'none')
}
window.addEventListener('resize', fit)
const path = location.pathname.replace(/\/$/, '')
if (local && path === '/privacidad') {
  layout('privacy')
  $('page').innerHTML = heading(
    'Uso de tus datos',
    'Los datos de contacto, preferencias y fotos se guardan solo en este equipo y se eliminan al detener el servicio. No se envían mensajes. Evita incluir documentos o datos personales reales.',
  )
} else {
  const entry = { '/comprar': 'buy', '/vender': 'sell', '/asesores': 'team' }[path]
  if (entry === 'team') {
    layout('team')
    $('page').innerHTML = '<p role="status">Verificando acceso…</p><div id="notice" role="alert"></div>'
  }
  if (entry) perform(() => go(entry))
  else render('home', false)
}
