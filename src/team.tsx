import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleAlert, ArrowLeft, ArrowRight, Check, CalendarDays } from 'lucide-react'
import { api, session, logout, local, type Member } from './lib/api'
import rules from '../functions/review.json'
import logo from './assets/imagotipo.png'
import { MUNICIPIOS_MTY } from './lib/municipios'
import './team.css'
import { Civil, Desk, Invite, FileLink } from './desk'

type Data = Record<string, string>
type Row = {
  estadoCivil: string
  [key: string]: unknown
  town: string
  municipio: string
  fraccionamiento: string
  coloniaInteres: string
  precioPedido: string
  presupuestoMax: string
  tipoPropiedad: string
  externalBuyer?: boolean
  assignedName: string
  assignedTo: string
  reviewState: string
  status: string
  nextDate: string
  followDates?: Record<string, string>
  recamaras: string
  banos: string
  pago: string
  street: string
  number: string
  unit: string
  calle: string
  followNote: string
  id: string
  nombre: string
  whatsapp: string
  redFlags?: string[]
  zonasInteres?: string[]
  revision: number
  possibleRepeat?: boolean
  propertyId?: string
  canEditHome?: boolean
  partial: boolean
  inactive: boolean
  options: Option[]
  history: Option[]
  fotoPaths?: string[]
  confirmedAt: number
}
type Option = {
  property: string
  id: string
  canOpen: boolean
  price: number
  col: string
  town: string
  rooms: string
  ownerName?: string
  intro?: string
  baths?: string
  payment: string[]
  reviewState: string
  stage?: string
  date?: string
  note?: string
  zone: string
  version?: number
}
type Staff = { uid: string; name: string }
type Report = {
  price: number
  id: string
  propertyId: string
  sellerId: string
  reportedBy: string
  owner: string
  zone: string
  address: string
  ref: string
}
const url = new URLSearchParams(location.search),
  kind = url.get('tipo') === 'sell' ? 'sell' : 'buy',
  sell = kind === 'sell',
  id = url.get('id'),
  review = url.get('tipo') === 'duplicados'
const route = (k: string, i?: string) => '/equipo?tipo=' + k + (i ? '&id=' + encodeURIComponent(i) : '')
const property = (i: string) => '/asesores?casa=' + encodeURIComponent(i)
const price = (n: unknown) => (n ? '$' + Number(n).toLocaleString('es-MX') : 'Sin precio')
const errorText = (e: unknown) =>
  e instanceof Error && !/internal|firebase/i.test(e.message)
    ? e.message
    : 'No se pudo completar. Actualiza la página y revisa tu conexión.'
const area = (d: Row) =>
  [sell ? d.fraccionamiento : d.coloniaInteres, d.town || d.municipio || d.zonasInteres?.[0]]
    .filter(Boolean)
    .join(', ') || 'Zona pendiente'
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Monterrey' }).format(new Date())
const label = (key: string) => (rules.labels as Data)[key] || key.replaceAll('_', ' ')
const risk = (s: string) => (s === 'Bloqueada' ? 'bad' : s === 'Revisada' ? 'ok' : 'warn')
const teamRole = await session().catch(() => null)
if (!teamRole) location.replace('/asesores')
const admin = teamRole?.role === 'admin'
const external = teamRole?.role === 'external'
const inbox = admin && url.get('tipo') === 'solicitudes'
const desk = ['cruces', 'documentos', 'usuarios'].includes(url.get('tipo') || '')
const adding = !sell && url.get('alta') === '1'
if ((external && sell) || (!admin && (review || url.get('tipo') === 'solicitudes')))
  location.replace(route('buy'))
const choices = ['1', '2', '3', '4+']
const stages = sell
  ? ['nuevo', 'contactado', 'en_proceso', 'cerrado', 'descartado']
  : ['nuevo', 'contactado', 'calificado', 'descartado']
export function App({ member }: { member: Member }) {
  return (
    <>
      <header>
        <a href="/asesores" className="brand">
          <img src={logo} alt="" />
          Viva<strong>Casa</strong>
        </a>
        <div>
          {member.name}
          <button
            className="link"
            onClick={async () => {
              await logout()
              location.replace('/')
            }}
          >
            Salir
          </button>
        </div>
      </header>
      <main>
        <nav className="simple" aria-label="Equipo">
          <a href="/asesores">Casas</a>
          <a className={!desk && !inbox && !review && !sell ? 'active' : ''} href={route('buy')}>
            Compras
          </a>
          <a className={url.get('tipo') === 'cruces' ? 'active' : ''} href={route('cruces')}>
            Cruces
          </a>
          <a className={url.get('tipo') === 'documentos' ? 'active' : ''} href={route('documentos')}>
            Expedientes
          </a>
        </nav>
        {!external && !id && !adding && (
          <div className="office">
            <a href={route('sell')}>Vendedores</a>
            {admin && (
              <>
                <a href={route('usuarios')}>Usuarios</a>
                <a href={route('cruces') + '&tab=equipo'}>Comisiones</a>
                <a href={route('duplicados')}>Duplicados</a>
                <a href="/admin">Panel</a>
              </>
            )}
          </div>
        )}
        {desk ? (
          <Desk member={member} />
        ) : inbox ? (
          <Introductions />
        ) : adding ? (
          <NewBuyer />
        ) : review && admin ? (
          <Duplicates />
        ) : id ? (
          <Detail />
        ) : (
          <Queue />
        )}
      </main>
    </>
  )
}
function Notice({ text }: { text: string }) {
  return text ? (
    <p className="notice" role="status">
      {text}
    </p>
  ) : null
}
function Queue() {
  const [rows, set] = useState<Row[]>([]),
    [cursor, next] = useState<string | null>(null),
    [busy, wait] = useState(true),
    [error, warn] = useState(''),
    [term, search] = useState(''),
    [filter, select] = useState('')
  async function load(from: string | null) {
    wait(true)
    warn('')
    try {
      const r = await api<{ rows: Row[]; next: string | null }>('cases', { kind, cursor: from })
      set((old) => (from ? old.concat(r.rows) : r.rows))
      next(r.next)
    } catch (e) {
      warn(errorText(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void Promise.resolve().then(() => load(null))
  }, [])
  const earliest = (d: Row) =>
    [d.nextDate, ...Object.values(d.followDates || {})].filter(Boolean).sort()[0]
  const due = (d: Row) => earliest(d) && earliest(d) <= today()
  const shown = rows.filter(
    (d) =>
      (filter === 'due'
        ? due(d)
        : filter === 'free'
          ? !d.assignedTo
          : filter === 'pending'
            ? !d.propertyId && !['descartado', 'cerrado'].includes(d.status)
            : true) &&
      [area(d), d.nombre, d.whatsapp, d.assignedName]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase()),
  )
  return (
    <>
      <div className="title">
        <div>
          <small>{admin ? 'Equipo Viva Casa' : external ? 'Asesor externo' : 'Mis clientes'}</small>
          <h1>{sell ? 'Propietarios' : 'Compradores'}</h1>
        </div>
        <span>
          {shown.length === rows.length ? rows.length : shown.length + ' de ' + rows.length} en lista
        </span>
      </div>
      {!sell && (
        <a className="button newBuyer" href={route('buy') + '&alta=1'}>
          Registrar comprador <ArrowRight />
        </a>
      )}
      <div className="tools">
        <input
          type="search"
          placeholder="Buscar por nombre, zona o teléfono"
          aria-label="Buscar en la lista"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Filtrar" value={filter} onChange={(e) => select(e.target.value)}>
          <option value="">Todos los registros</option>
          {admin && <option value="free">Sin asignar</option>}
          <option value="due">Para hoy o vencidos</option>
          {sell && <option value="pending">Sin vincular</option>}
        </select>
      </div>
      <Notice text={error} />
      <section className="rows">
        {shown.map((d) => (
          <a key={d.id} href={route(kind, d.id)} className="row">
            <div>
              <b>{d.nombre}</b>
              <span>{area(d)}</span>
            </div>
            <div>
              <b>{price(sell ? d.precioPedido : d.presupuestoMax)}</b>
              <span>{sell ? d.tipoPropiedad : d.pago || 'Pago por confirmar'}</span>
            </div>
            <div>
              <span className={'tag ' + (sell ? risk(d.reviewState) : '')}>
                {sell ? d.reviewState || 'Por revisar' : d.status?.replaceAll('_', ' ')}
              </span>
              <span>
                {sell && d.propertyId ? 'Vinculada · ' : ''}
                {d.assignedName || 'Sin asignar'}
              </span>
            </div>
            <div>
              {d.possibleRepeat && <span className="tag warn">Posible repetición</span>}
              <span className={due(d) ? 'urgent' : ''}>{earliest(d) || 'Sin fecha'}</span>
            </div>
            <ArrowRight />
          </a>
        ))}
        {!shown.length && !busy && (
          <p>
            {term || filter
              ? 'Sin resultados en los registros cargados.'
              : admin
                ? 'Sin solicitudes pendientes.'
                : 'Aún no tienes clientes asignados en esta lista.'}
          </p>
        )}
      </section>
      {busy ? <p>Cargando…</p> : cursor && <button onClick={() => load(cursor)}>Cargar más</button>}
    </>
  )
}
function NewBuyer() {
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [token] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => n.toString(16).padStart(2, '0')).join(
      '',
    ),
  )
  async function submit(form: HTMLFormElement) {
    if (busy) return
    const f = Object.fromEntries(new FormData(form)) as Data
    const tel = f.tel.replace(/[\s()-]/g, '').replace(/^\+52/, '')
    if (!/^\d{10}$/.test(tel)) return warn('Escribe los 10 dígitos del WhatsApp.')
    wait(true)
    warn('')
    try {
      const result = await api<{ id: string }>('newBuyer', {
        kind: 'buy',
        token,
        values: {
          name: f.name,
          estadoCivil: f.estadoCivil,
          tel,
          town: f.town,
          col: f.col,
          price: Number(f.price),
          rooms: f.rooms,
          pay: f.pay,
          permission: f.permission === 'on',
        },
      })
      location.replace(route('buy', result.id) + '&cruces=1')
    } catch (e) {
      wait(false)
      warn(errorText(e))
    }
  }
  return (
    <section className="newForm">
      <a href={route('buy')}>
        <ArrowLeft /> Mis compradores
      </a>
      <h1>Registrar comprador</h1>
      <p>Solo tú y administración podrán ver este contacto.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit(e.currentTarget)
        }}
      >
        <fieldset disabled={busy}>
          <div className="grid">
            <label>
              Nombre
              <input name="name" required minLength={2} maxLength={70} autoComplete="off" />
            </label>
            <label>
              WhatsApp de México
              <input
                name="tel"
                type="tel"
                required
                maxLength={24}
                autoComplete="off"
                placeholder="10 dígitos"
              />
            </label>
            <label>
              Municipio
              <input name="town" required minLength={2} list="towns" maxLength={65} />
              <datalist id="towns">
                {MUNICIPIOS_MTY.map((m) => (
                  <option key={m.value} value={m.label} />
                ))}
              </datalist>
            </label>
            <label>
              Presupuesto máximo · MXN
              <input
                type="number"
                name="price"
                inputMode="numeric"
                required
                min={10000}
                max={999999999}
              />
            </label>
            <Civil />
          </div>
          <details>
            <summary>Colonia, recámaras y forma de pago</summary>
            <div className="grid">
              <label>
                Colonia (opcional)
                <input name="col" placeholder="Cualquier colonia" maxLength={90} />
              </label>
              <Choose name="rooms" current="" title="Recámaras mínimas" values={choices} />
              <Choose
                name="pay"
                current=""
                title="Forma de pago"
                values={['Infonavit', 'Banco', 'Contado', 'Otro', 'Aún no sé']}
              />
            </div>
          </details>
          <label className="check">
            <input type="checkbox" required name="permission" />
            El comprador autorizó compartir sus datos con Viva Casa.
          </label>
          <Notice text={error} />
          <button className="save">
            {busy ? 'Guardando…' : 'Guardar y ver cruces'} <ArrowRight />
          </button>
        </fieldset>
      </form>
    </section>
  )
}
type Intro = {
  id: string
  buyer: string
  property: string
  name: string
  current: boolean
  requestedBy: string
  owner: string
  col: string
  price: number
}
function Introductions() {
  const [rows, set] = useState<Intro[]>([])
  const [busy, wait] = useState(true)
  const [message, msg] = useState('')
  async function load() {
    try {
      set(await api<Intro[]>('introductions'))
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [])
  async function attend(r: Intro) {
    if (!confirm('¿Ya revisaste la solicitud? Se quitará de pendientes. Los datos seguirán privados.'))
      return
    wait(true)
    msg('')
    try {
      await api('attendIntro', { id: r.id })
      await load()
    } catch (e) {
      msg(errorText(e))
      wait(false)
    }
  }
  return (
    <>
      <h1>Solicitudes de colaboración</h1>
      <p>
        Revisa la captación y acuerda las condiciones antes de coordinar una visita. Atender una
        solicitud no comparte datos.
      </p>
      <Notice text={message} />
      {busy && <p role="status">Actualizando…</p>}
      {!busy && !rows.length && !message && <section>No hay solicitudes pendientes.</section>}
      {rows.map((r) => (
        <section key={r.id}>
          <h2>
            {r.col} · {price(r.price)}
          </h2>
          <p>
            Comprador · <b>{r.name}</b>
          </p>
          <p>
            Solicitó · {r.requestedBy} · Captó · {r.owner}
          </p>
          {!r.current && (
            <p className="notice">
              El cruce o la asignación cambió. Confirma la vigencia antes de continuar.
            </p>
          )}
          <div className="actions">
            <a href={route('buy', r.buyer)}>Revisar comprador</a>
            <a href={property(r.property)}>Revisar propiedad</a>
            <button disabled={busy} onClick={() => attend(r)}>
              Marcar atendida
            </button>
          </div>
        </section>
      ))}
      {rows.length === 15 && (
        <p>Se muestran 15 solicitudes. Al atenderlas se cargarán las siguientes.</p>
      )}
    </>
  )
}
function Duplicates() {
  const [rows, set] = useState<Report[]>([]),
    [info, msg] = useState('Cargando…'),
    [busy, wait] = useState(false)
  useEffect(() => {
    api<Report[]>('duplicates')
      .then((x) => {
        set(x)
        msg('')
      })
      .catch((e) => msg(errorText(e)))
  }, [])
  async function decide(d: Report, link: boolean) {
    if (
      !confirm(
        link
          ? '¿Confirmas que es la misma propiedad? Se conservará el captador original. Al vincular un propietario se pausará la ficha para verificarla.'
          : '¿Cerrar el reporte sin vincular? Si es otra unidad, corrige su dirección al registrarla.',
      )
    )
      return
    wait(true)
    try {
      await api('resolve', { id: d.id, link })
      set((old) => old.filter((r) => r.id !== d.id))
      msg('Resolución registrada.')
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <h1>Posibles duplicados</h1>
      <p>
        Comprueba la dirección, el interior y la autorización del propietario. Cada reporte conserva a
        quien hizo la captura.
      </p>
      <Notice text={info} />
      {rows.map((r) => (
        <section key={r.id}>
          <h2>
            {r.address} · {r.zone}
          </h2>
          <p>
            Captación original de {r.owner}. Registro adicional de {r.reportedBy}
            {r.ref ? ' · ' + r.ref : ''}
            {r.price ? ' · ' + price(r.price) : ''}
          </p>
          <div className="actions">
            <a href={property(r.propertyId)}>Ver inmueble</a>
            {r.sellerId && <a href={route('sell', r.sellerId)}>Ver propietario</a>}
            <button disabled={busy} onClick={() => decide(r, true)}>
              {r.sellerId ? 'Vincular a la ficha' : 'Confirmar duplicado'}
            </button>
            <button disabled={busy} className="secondary" onClick={() => decide(r, false)}>
              Cerrar sin vincular
            </button>
          </div>
        </section>
      ))}
      {!rows.length && !info && <section>Sin duplicados pendientes.</section>}
    </>
  )
}
function Choose({
  name,
  title,
  current,
  values,
}: {
  name: string
  title: string
  current: string
  values: string[] | Data
}) {
  const pairs = Array.isArray(values)
    ? values.map((v) => [v, v.replaceAll('_', ' ')])
    : Object.entries(values)
  return (
    <label>
      {title}
      <select name={name} defaultValue={current || ''}>
        <option value="">Pendiente</option>
        {pairs.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
function Detail() {
  const [related, showRelated] = useState(!sell && url.get('cruces') === '1')
  const [edited, dirty] = useState(false),
    [d, set] = useState<Row | null>(null),
    [team, staff] = useState<Staff[]>([]),
    [info, msg] = useState('Cargando…'),
    [busy, wait] = useState(false),
    [images, photos] = useState<string[]>([])
  useEffect(() => {
    api<Row>('task', { kind, id })
      .then((r) => {
        set(r)
        msg('')
      })
      .catch((e) => msg(errorText(e)))
    if (admin)
      api<Staff[]>('roster')
        .then(staff)
        .catch((e) => msg(errorText(e)))
  }, [])
  if (!d)
    return (
      <>
        <a href={route(kind)}>Volver a la lista</a>
        <Notice text={info} />
      </>
    )
  const row = d
  const status = sell ? row.reviewState || 'Por revisar' : row.status
  async function change(action: string, data: object) {
    wait(true)
    msg('')
    try {
      await api(action, { id, kind, revision: row.revision, ...data })
      const fresh = await api<Row>('task', { kind, id })
      set(fresh)
      dirty(false)
      msg(action === 'assign' ? 'Asignación actualizada.' : 'Datos guardados.')
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  async function save(form: HTMLFormElement) {
    const fields = Object.fromEntries(new FormData(form)) as Data
    const price = fields.price ? Number(fields.price) : null
    await change('qualify', {
      values: { ...fields, price, ...(!sell ? { reconfirm: !!fields.reconfirm } : {}) },
    })
  }
  async function see() {
    try {
      const files = await api<{ src: string }[]>('pictures', { kind, id })
      photos(files.map((f) => f.src))
      if (!files.length) msg('No hay fotos disponibles.')
    } catch (e) {
      msg(errorText(e))
    }
  }
  return (
    <>
      <a className="back" href={route(kind)}>
        <ArrowLeft /> {sell ? 'Propietarios' : 'Compradores'}
      </a>
      <div className="title">
        <div>
          <small>
            {sell ? 'Venta' : 'Compra'} · {row.assignedName || 'Sin asignar'}
          </small>
          <h1>{row.nombre}</h1>
          <FileLink kind={kind} id={id!} value={row.estadoCivil} />
          <p>
            {area(row)} · {row.whatsapp}
          </p>
        </div>
        <div className="actions">
          {!local && /^\d{10}$/.test(row.whatsapp) && !row.whatsapp.startsWith('0') && (
            <a
              className="button"
              href={'https://wa.me/52' + row.whatsapp}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          )}
          {admin && (
            <a href={'/admin/' + (sell ? 'vendedores' : 'leads') + '/' + id}>Expediente completo</a>
          )}
        </div>
      </div>
      {sell && !related && !!row.redFlags?.length && (
        <p className="riskSummary">{row.redFlags.map(label).join(' · ')}</p>
      )}
      {admin && !!row.externalBuyer && (
        <p className="notice">Comprador de la red externa. Conserva a su asesor de origen.</p>
      )}
      {admin && !row.externalBuyer && (
        <form
          className="tools assign"
          key={(row.assignedTo || 'pending') + '-' + team.length}
          onSubmit={(e) => {
            e.preventDefault()
            void change('assign', { uid: new FormData(e.currentTarget).get('uid') })
          }}
        >
          <label>
            Responsable
            <select name="uid" defaultValue={row.assignedTo || ''}>
              <option value="">Sin asignar</option>
              {team.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={edited || busy || !team.length}>Guardar asignación</button>
        </form>
      )}
      <Notice text={info} />
      <div className="switch" role="group" aria-label="Vista del cliente">
        <button aria-pressed={!related} onClick={() => showRelated(false)}>
          Ficha{edited ? ' · Sin guardar' : ''}
        </button>
        <button aria-pressed={related} onClick={() => showRelated(true)}>
          {sell
            ? 'Inventario' +
              (row.redFlags?.length
                ? ' · ' + row.redFlags.length + (row.redFlags.length === 1 ? ' alerta' : ' alertas')
                : '')
            : 'Cruces · ' + row.options.length}
        </button>
      </div>
      <div className={'split ' + (related ? 'related' : 'record')}>
        <form
          key={row.revision}
          onChange={() => dirty(true)}
          onSubmit={(e) => {
            e.preventDefault()
            void save(e.currentTarget)
          }}
        >
          <section>
            <div className="title">
              <h2>{sell ? 'Ficha de venta' : 'Preferencias'}</h2>
              <span className={'tag ' + (sell ? risk(status) : '')}>{status?.replaceAll('_', ' ')}</span>
            </div>
            <fieldset disabled={busy}>
              <div className="grid">
                <label>
                  Municipio
                  <input
                    required
                    list="towns"
                    name="town"
                    maxLength={65}
                    defaultValue={row.town || row.municipio || row.zonasInteres?.[0]}
                  />
                  <datalist id="towns">
                    {MUNICIPIOS_MTY.map((m) => (
                      <option key={m.value}>{m.label}</option>
                    ))}
                  </datalist>
                </label>
                <label>
                  Colonia
                  <input
                    required={sell}
                    name="col"
                    maxLength={90}
                    defaultValue={sell ? row.fraccionamiento : row.coloniaInteres}
                  />
                </label>
                <label>
                  {sell ? 'Precio pedido' : 'Presupuesto máximo'} · MXN
                  <input
                    type="number"
                    min="10000"
                    max="999999999"
                    placeholder="Por definir"
                    name="price"
                    defaultValue={sell ? row.precioPedido : row.presupuestoMax}
                  />
                </label>
                <Choose name="rooms" title="Recámaras" current={row.recamaras} values={choices} />
                {sell ? (
                  <>
                    <Choose name="baths" title="Baños" current={row.banos} values={choices} />
                    <Choose
                      name="type"
                      title="Tipo de propiedad"
                      current={row.tipoPropiedad}
                      values={['Casa', 'Departamento', 'Terreno', 'Otro']}
                    />
                    <label>
                      Calle
                      <input name="street" maxLength={80} defaultValue={row.street || row.calle} />
                    </label>
                    <div className="numbers">
                      <label>
                        Exterior
                        <input name="number" maxLength={16} defaultValue={row.number} />
                      </label>
                      <label>
                        Interior
                        <input name="unit" maxLength={20} defaultValue={row.unit} />
                      </label>
                    </div>
                  </>
                ) : (
                  <Choose
                    name="pay"
                    title="Forma de pago"
                    current={row.pago}
                    values={['Infonavit', 'Banco', 'Contado', 'Otro', 'Aún no sé']}
                  />
                )}
                <Choose name="status" title="Estado" current={row.status} values={stages} />
              </div>
              {sell && (
                <>
                  <details className="reviewFields">
                    <summary>Revisión del inmueble</summary>
                    <div className="grid">
                      {Object.entries(rules.checks).map(([k, def]) => (
                        <Choose
                          key={k}
                          name={k}
                          title={String(def[0])}
                          current={String(row[k] ?? '')}
                          values={def[1] as Data}
                        />
                      ))}
                    </div>
                  </details>
                </>
              )}
              <label>
                Próximo contacto
                <input type="date" name="nextDate" defaultValue={row.nextDate} />
              </label>
              <label>
                Notas de seguimiento
                <textarea
                  rows={3}
                  name="followNote"
                  maxLength={500}
                  defaultValue={row.followNote}
                  placeholder="Acuerdo y siguiente paso, sin datos sensibles"
                />
              </label>
              {!sell && (
                <label className="check">
                  <input type="checkbox" name="reconfirm" /> El cliente confirmó hoy que sigue buscando.
                </label>
              )}
              {edited && <p>Guarda los cambios antes de continuar.</p>}
              <button className="save">
                <Check /> Guardar ficha
              </button>
            </fieldset>
          </section>
        </form>
        <aside>
          {sell ? (
            <section>
              <h2>Vincular al inventario</h2>
              {row.possibleRepeat && (
                <p className="notice">
                  Hay otra solicitud con el mismo número y zona. Verifica el domicilio.
                </p>
              )}
              {row.redFlags?.map((k) => (
                <p key={k} className="flag">
                  <CircleAlert />
                  {label(k)}
                </p>
              ))}
              <p>
                {row.propertyId
                  ? 'La propiedad ya tiene ficha. Los cambios de precio, dirección o riesgos requieren verificarla de nuevo.'
                  : row.reviewState === 'Bloqueada'
                    ? 'Aclara las alertas de titularidad u ocupación antes de activar. Puedes crear un borrador.'
                    : 'Guarda los datos y verifica dirección, escrituras, ocupación, predial y crédito antes de activar.'}
              </p>
              {edited ? (
                <p className="notice">Guarda la ficha antes de pasar al inventario.</p>
              ) : row.propertyId ? (
                row.canEditHome ? (
                  <a className="button" href={property(row.propertyId)}>
                    Ver propiedad
                  </a>
                ) : (
                  <p>El captador original conserva el inventario. Coordina con administración.</p>
                )
              ) : (
                <a className="button" href={'/asesores?vendedor=' + id}>
                  Preparar propiedad <ArrowRight />
                </a>
              )}
              {!!row.fotoPaths?.length && (
                <>
                  <button className="link" onClick={see}>
                    Ver fotos del vendedor
                  </button>
                  {images.map((s, i) => (
                    <img key={i} src={s} alt="Inmueble" />
                  ))}
                </>
              )}
            </section>
          ) : (
            <>
              <h2>Casas compatibles · {row.options.length}</h2>
              {edited && <p className="notice">Guarda la ficha para actualizar las coincidencias.</p>}
              {row.partial && <p>Resultado parcial de 40 propiedades del municipio.</p>}
              {!row.options.length && (
                <section>
                  {row.inactive
                    ? 'Falta presupuesto, consentimiento o vigencia de la búsqueda. Revisa la ficha.'
                    : 'Sin coincidencias vigentes para estos criterios.'}
                </section>
              )}
              {row.options.map((o) => (
                <Follow key={o.id} o={o} edited={edited} />
              ))}
              {!!row.history.length && (
                <section>
                  <h3>Seguimientos fuera del cruce actual</h3>
                  {row.history.map((o) => (
                    <p key={o.property}>
                      {o.zone} · {o.stage} {o.date} · {o.note}
                    </p>
                  ))}
                </section>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  )
}
function Follow({ o, edited }: { o: Option; edited: boolean }) {
  const [sent, setSent] = useState('')
  const intro = o.intro || sent
  const anonymous = !o.canOpen
  async function request() {
    wait(true)
    msg('')
    try {
      const result = await api<{ intro: string }>('introduce', { id, kind, property: o.id })
      setSent(result.intro)
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  const [busy, wait] = useState(false),
    [version, set] = useState(o.version || 0),
    [message, msg] = useState('')
  async function submit(form: HTMLFormElement) {
    wait(true)
    msg('')
    try {
      await api('follow', {
        id,
        kind,
        property: o.id,
        version,
        ...Object.fromEntries(new FormData(form)),
      })
      set((v) => v + 1)
      msg('Seguimiento guardado.')
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section>
      <h3>
        {o.col} · {price(o.price)}
      </h3>
      <p>
        {o.rooms} rec. · {o.baths ? o.baths + (o.baths === '1' ? ' baño · ' : ' baños · ') : ''}
        {o.payment.join(' / ')}
      </p>
      {anonymous ? (
        <p className="privateLabel">Cruce anónimo · Viva Casa</p>
      ) : (
        <p>Captó {o.ownerName || 'Viva Casa'}</p>
      )}
      {o.reviewState === 'Con alertas' && (
        <p className="notice">Hay alertas. Verifica con Viva Casa antes de ofrecerla.</p>
      )}
      {o.canOpen && <a href={property(o.id)}>Ver propiedad</a>}
      {anonymous && (
        <div className="introBox">
          <Invite buyer={id!} property={o.id} disabled={edited || busy} />
          {intro ? (
            <p role="status">
              {intro === 'pending'
                ? 'Solicitud enviada a Viva Casa'
                : 'Solicitud atendida por Viva Casa'}
            </p>
          ) : (
            <>
              <button className="link" disabled={busy || edited} onClick={request}>
                Pedir apoyo a Viva Casa
              </button>
            </>
          )}
        </div>
      )}
      {(!anonymous || !external) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(e.currentTarget)
          }}
        >
          <label>
            Seguimiento
            <select name="stage" defaultValue={o.stage}>
              {rules.stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Fecha de seguimiento o visita
            <input name="date" type="date" defaultValue={o.date} />
          </label>
          <label>
            Acuerdo
            <textarea rows={2} name="note" maxLength={300} defaultValue={o.note} />
          </label>
          <button className="secondary" disabled={busy}>
            <CalendarDays />
            Guardar seguimiento
          </button>
        </form>
      )}
      <Notice text={message} />
    </section>
  )
}
if (teamRole) createRoot(document.getElementById('root')!).render(<App member={teamRole} />)
