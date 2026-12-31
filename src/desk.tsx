import { useState, useEffect, type ReactNode } from 'react'
import { ArrowRight, ArrowLeft, UserPlus, Copy, MessageCircle } from 'lucide-react'
import { api, local, type Member } from './lib/api'
import lists from '../functions/requirements.json'
import './desk.css'

const params = new URLSearchParams(location.search)
const kind = params.get('kind') || 'buy',
  id = params.get('id'),
  tab = params.get('tab') || ''
const inbox = '/equipo?tipo=cruces',
  files = '/equipo?tipo=documentos',
  contact = inbox + '&tab=contactos'
const lead = (kind: string, id: string) =>
  kind === 'home'
    ? '/asesores?casa=' + encodeURIComponent(id)
    : '/equipo?tipo=' + kind + '&id=' + encodeURIComponent(id)
const money = (n: number) => '$' + Number(n).toLocaleString('es-MX')
type Labels = Record<string, string>
const civil: Labels = lists.civil
const civilText = (v: string) => civil[v] || 'Estado civil por confirmar'
const fileUrl = (k: string, key: string) => files + '&kind=' + k + '&id=' + encodeURIComponent(key)
export function FileLink({ kind, id, value }: { kind: string; id: string; value: string }) {
  return (
    <a href={fileUrl(kind, id)}>
      {civilText(value)} · Ver expediente <ArrowRight />
    </a>
  )
}
function error(e: unknown) {
  return e instanceof Error && !/firebase|internal/i.test(e.message)
    ? e.message
    : 'Intenta de nuevo. Revisa tu conexión y tu sesión.'
}
function Status({ msg }: { msg: string }) {
  return msg ? (
    <p className="notice" role="status">
      {msg}
    </p>
  ) : null
}
type Page<T> = { rows: T[]; next: string | null; partial?: boolean }
function Paged<T>({
  action,
  data = {},
  empty,
  children,
}: {
  action: string
  data?: object
  empty: string
  children: (t: T) => ReactNode
}) {
  const [rows, setRows] = useState<T[]>([]),
    [cursor, setCursor] = useState(''),
    [next, setNext] = useState(''),
    [busy, setBusy] = useState(true),
    [msg, setMsg] = useState(''),
    [partial, setPartial] = useState(false)
  const payload = JSON.stringify(data)
  useEffect(() => {
    let current = true
    api<Page<T>>(action, { ...JSON.parse(payload), cursor })
      .then((r) => {
        if (!current) return
        setRows((prev) => (cursor ? [...prev, ...r.rows] : r.rows))
        setNext(r.next || '')
        if (r.partial) setPartial(true)
      })
      .catch((e) => {
        if (current) setMsg(error(e))
      })
      .finally(() => {
        if (current) setBusy(false)
      })
    return () => {
      current = false
    }
  }, [action, payload, cursor])
  return (
    <>
      {rows.map(children)}
      {busy ? (
        <p role="status">Cargando…</p>
      ) : (
        !msg && !rows.length && <section>{next ? 'Sin resultados en el lote revisado.' : empty}</section>
      )}
      {partial && <p>Se revisaron hasta 40 casas por búsqueda.</p>}
      <Status msg={msg} />
      {next && !busy && !msg && (
        <button
          className="secondary"
          onClick={() => {
            setBusy(true)
            setCursor(next)
          }}
        >
          {action === 'matches' ? 'Revisar más compradores' : 'Ver más'}
        </button>
      )}
    </>
  )
}
export function Civil({ current = '', change }: { current?: string; change?: (s: string) => void }) {
  return (
    <label>
      Estado civil
      <select name="estadoCivil" defaultValue={current} onChange={(e) => change?.(e.target.value)}>
        <option value="">Por confirmar</option>
        {Object.entries(civil).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
type RecordFile = {
  title: string
  estadoCivil: string
  joint: string
  checklist: Labels
  version: number
}
function Checklist() {
  const [record, set] = useState<RecordFile | null>(null),
    [msg, notify] = useState(''),
    [busy, wait] = useState(false),
    [dirty, edit] = useState(false)
  useEffect(() => {
    api<RecordFile>('file', { id, kind })
      .then(set)
      .catch((e) => notify(error(e)))
  }, [])
  useEffect(() => {
    if (!dirty) return
    const prevent = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  if (!record) return <Status msg={msg || 'Cargando expediente…'} />
  const { title, estadoCivil, joint, version, checklist } = record,
    buy = kind === 'buy'
  const fields = {
    ...(buy ? lists.buy : lists.sell),
    ...(estadoCivil === 'casado' ? lists.married : {}),
  }
  const missing = Object.entries(fields)
    .filter(([k]) => !checklist[k])
    .map(([, v]) => v)
  const needed = Object.keys(fields).filter((k) => checklist[k] !== 'na').length
  function patch(data: Partial<RecordFile>) {
    set((prev) => (prev ? { ...prev, ...data } : prev))
    edit(true)
    notify('')
  }
  async function save() {
    wait(true)
    try {
      const result = await api<{ version: number }>('saveFile', {
        id,
        kind,
        version,
        estadoCivil,
        joint,
        checklist,
      })
      set((prev) => (prev ? { ...prev, version: result.version } : prev))
      edit(false)
      notify('Cambios guardados.')
    } catch (e) {
      notify(error(e))
    } finally {
      wait(false)
    }
  }
  const group = (fields: Labels, steps = false) =>
    Object.entries(fields).map(([k, v]) => (
      <label key={k} className="docRow">
        {v}
        <select
          value={checklist[k] || ''}
          data-status={checklist[k]}
          onChange={(e) => {
            const changed = { ...checklist }
            if (e.target.value) changed[k] = e.target.value
            else delete changed[k]
            patch({ checklist: changed })
          }}
        >
          <option value="">Pendiente</option>
          <option value="received">{steps ? 'Listo' : 'Recibido'}</option>
          <option value="na">No aplica</option>
        </select>
      </label>
    ))
  return (
    <div className="desk">
      <a href={lead(kind, id!)}>
        <ArrowLeft /> Volver a la ficha
      </a>
      <h1>{title}</h1>
      <p>Expediente de {buy ? 'compra' : 'venta'} · Solo seguimiento, sin adjuntar archivos.</p>
      <fieldset disabled={busy}>
        <section>
          <Civil
            current={estadoCivil}
            change={(v) => {
              const changed = { ...checklist }
              if (v !== 'casado') delete changed.matrimonio
              patch({ estadoCivil: v, checklist: changed })
            }}
          />
          {!estadoCivil && (
            <p className="notice">
              Falta confirmar si {buy ? 'el comprador' : 'el vendedor'} está casado.
            </p>
          )}
          {estadoCivil === 'casado' && (
            <p>Confirma si se necesita el acta de matrimonio y la participación del cónyuge.</p>
          )}
          {buy && (
            <label>
              ¿Crédito conyugal?
              <select value={joint} onChange={(e) => patch({ joint: e.target.value })}>
                <option value="">Por confirmar</option>
                <option value="si">Sí</option>
                <option value="no">No</option>
              </select>
            </label>
          )}
        </section>
        <section>
          <div className="title">
            <h2>Para el avalúo</h2>
            <span className="tag ok">
              {needed - missing.length} de {needed} recibidos
            </span>
          </div>
          <progress max={needed || 1} value={needed - missing.length} />
          {group(fields)}
          {!!missing.length && (
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    'Para el avalúo nos falta lo siguiente\n• ' + missing.join('\n• '),
                  )
                  notify('Pendientes copiados.')
                } catch {
                  notify('No se pudo copiar la lista.')
                }
              }}
            >
              Copiar pendientes ({missing.length})
            </button>
          )}
        </section>
        {buy && (
          <section>
            <details>
              <summary>Proceso Infonavit · Casa usada</summary>
              {joint === 'si' && (
                <p>
                  Crédito conyugal · Confirmar ambas firmas y una carta de no propiedad con el equipo.
                </p>
              )}
              {group(lists.steps, true)}
            </details>
          </section>
        )}
        <div className="dock">
          <Status msg={msg} />
          <button className="save" disabled={!dirty || busy} onClick={save}>
            {busy ? 'Guardando…' : dirty ? 'Guardar cambios' : 'Sin cambios pendientes'}
          </button>
        </div>
      </fieldset>
    </div>
  )
}
type FileRow = {
  id: string
  nombre?: string
  town: string
  col: string
  estadoCivil: string
  street?: string
  number?: string
  ref?: string
  price?: number
  fraccionamiento?: string
  coloniaInteres?: string
}
function Documents({ external }: { external: boolean }) {
  if (id) return <Checklist />
  const home = kind === 'home'
  return (
    <div className="desk">
      <h1>Expedientes</h1>
      <div className="tabs">
        <a className={kind === 'buy' ? 'active' : ''} href={files}>
          Compradores
        </a>
        {!external && (
          <a className={kind === 'sell' ? 'active' : ''} href={files + '&kind=sell'}>
            Vendedores
          </a>
        )}
        <a className={home ? 'active' : ''} href={files + '&kind=home'}>
          Casas
        </a>
      </div>
      <Paged<FileRow>
        action={home ? 'homes' : 'cases'}
        data={home ? {} : { kind }}
        empty="Sin expedientes en esta categoría."
      >
        {(r) => (
          <a className="entry" key={r.id} href={fileUrl(kind, r.id)}>
            <div>
              {r.nombre || r.col || 'Propiedad'}
              <p>
                {(home ? [r.street, r.number, r.ref] : [r.fraccionamiento || r.coloniaInteres, r.town])
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <span className={'tag ' + (r.estadoCivil ? 'ok' : 'warn')}>
                {home && !r.estadoCivil ? 'Ver vendedor' : civilText(r.estadoCivil)}
              </span>
            </div>
            <ArrowRight />
          </a>
        )}
      </Paged>
    </div>
  )
}
type Invitation = { id: string; version: number }
export function Invite({
  buyer,
  property,
  reply,
  disabled = false,
}: {
  buyer?: string
  property?: string
  reply?: Invitation
  disabled?: boolean
}) {
  const [busy, wait] = useState(false),
    [msg, notify] = useState('')
  return (
    <details className="join">
      <summary>{reply ? 'Aceptar colaboración' : 'Contactar al asesor'}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const data = {
            phone: String(f.get('phone'))
              .replace(/[\s()-]/g, '')
              .replace(/^\+52/, ''),
            consent: f.has('consent'),
          }
          wait(true)
          try {
            if (reply)
              await api('reply', { id: reply.id, version: reply.version, decision: 'accept', ...data })
            else await api('invite', { id: buyer, property, ...data })
            location.assign(contact)
          } catch (e) {
            notify(error(e))
            wait(false)
          }
        }}
      >
        <label>
          Mi WhatsApp profesional
          <input
            type="tel"
            name="phone"
            required
            autoComplete="off"
            maxLength={20}
            placeholder="10 dígitos"
          />
        </label>
        <label className="check">
          <input type="checkbox" name="consent" required />
          Acepto compartir mi nombre y WhatsApp con el otro asesor cuando ambos aceptemos.
        </label>
        <button disabled={busy || disabled}>
          {reply ? 'Aceptar y ver contacto' : 'Enviar invitación'}
        </button>
        <Status msg={msg} />
      </form>
    </details>
  )
}
type Link = Invitation & {
  current: boolean
  sent: boolean
  status: string
  phone?: string
  peer?: string
  name?: string
  buyer?: string
  house?: string
  zone: string
  team?: string
  fee?: string
  amount?: number | null
}
const stages: Labels = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  closed: 'Cerrada',
  declined: 'Rechazada',
}
function Connection({ row: r, office }: { row: Link; office: boolean }) {
  const [busy, wait] = useState(false),
    [msg, notify] = useState('')
  async function update(fee?: string, amount?: number | null) {
    if (!fee && !confirm('¿Cerrar esta colaboración? Dejarán de verse los teléfonos en la app.')) return
    wait(true)
    try {
      await api(fee ? 'commission' : 'reply', {
        id: r.id,
        version: r.version,
        ...(fee ? { fee, amount } : { decision: 'close' }),
      })
      location.reload()
    } catch (e) {
      notify(error(e))
      wait(false)
    }
  }
  const pending = r.status === 'pending'
  return (
    <section>
      <small>{office ? r.team : r.sent ? 'Enviada' : 'Recibida'}</small>
      <h3>{r.zone}</h3>
      <p>
        {r.name && r.name + ' · '}
        {stages[r.status]}
        {!r.current ? ' · Sin vigencia' : ''}
      </p>
      {office ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            void update(String(f.get('fee')), f.get('amount') ? Number(f.get('amount')) : null)
          }}
        >
          <div className="grid">
            <label>
              Comisión Viva Casa
              <select name="fee" defaultValue={r.fee} disabled={busy}>
                {['Pendiente', 'Acordada', 'Cobrada', 'Sin comisión'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Parte de Viva Casa · MXN
              <input
                name="amount"
                type="number"
                inputMode="numeric"
                min="0"
                max="999999999"
                placeholder="Por definir"
                defaultValue={r.amount ?? ''}
              />
            </label>
          </div>
          <button disabled={busy}>Guardar comisión</button>
        </form>
      ) : (
        <>
          {r.current && pending && !r.sent && <Invite reply={r} disabled={busy} />}
          {r.phone && (
            <div className="privateLabel">
              {r.peer} ·{' '}
              {local ? (
                r.phone
              ) : (
                <a href={'https://wa.me/52' + r.phone} rel="noreferrer" target="_blank">
                  WhatsApp {r.phone}
                </a>
              )}
            </div>
          )}
          {(pending || r.status === 'accepted') && (
            <button className="link" disabled={busy} onClick={() => update()}>
              {pending ? (r.sent ? 'Cancelar solicitud' : 'Rechazar') : 'Cerrar colaboración'}
            </button>
          )}
        </>
      )}
      <div className="actions">
        {r.buyer && <a href={lead('buy', r.buyer)}>Ver comprador</a>}
        {r.house && <a href={lead('home', r.house)}>Ver casa</a>}
      </div>
      <Status msg={msg} />
    </section>
  )
}
type Group = {
  id: string
  name: string
  town: string
  options: {
    id: string
    col: string
    price: number
    rooms: string
    baths: string
    canOpen: boolean
    invitation: string
  }[]
}
function Matches({ admin }: { admin: boolean }) {
  const office = tab === 'equipo' && admin
  return (
    <div className="desk">
      <h1>Cruces</h1>
      <div className="tabs">
        <a href={inbox} className={!tab ? 'active' : ''}>
          Coincidencias
        </a>
        <a href={contact} className={tab === 'contactos' ? 'active' : ''}>
          Colaboraciones
        </a>
        {admin && (
          <a href={inbox + '&tab=equipo'} className={office ? 'active' : ''}>
            Comisiones
          </a>
        )}
      </div>
      {office || tab === 'contactos' ? (
        <>
          {office && (
            <a href="/equipo?tipo=solicitudes">
              Solicitudes de apoyo a Viva Casa <ArrowRight />
            </a>
          )}
          <Paged<Link>
            action="connections"
            data={{ team: office }}
            empty="Aquí aparecerán las invitaciones para colaborar."
          >
            {(r) => <Connection key={r.id} row={r} office={office} />}
          </Paged>
        </>
      ) : (
        <>
          <p>Casas compatibles con las búsquedas activas.</p>
          <Paged<Group>
            action="matches"
            empty="Sin cruces vigentes. Revisa la zona, el presupuesto y la disponibilidad."
          >
            {(r) => (
              <section key={r.id}>
                <a href={lead('buy', r.id) + '&cruces=1'}>
                  {r.name} · {r.town} <ArrowRight />
                </a>
                {r.options.map((o) => (
                  <div className="option" key={o.id}>
                    <h3>
                      {o.col} · {money(o.price)}
                    </h3>
                    <p>
                      {o.rooms} rec. · {o.baths} baños
                    </p>
                    {o.canOpen ? (
                      <a href={lead('home', o.id)}>
                        Ver casa <ArrowRight />
                      </a>
                    ) : o.invitation ? (
                      <a href={contact}>
                        Colaboración · {stages[o.invitation]} <ArrowRight />
                      </a>
                    ) : (
                      <Invite buyer={r.id} property={o.id} />
                    )}
                  </div>
                ))}
              </section>
            )}
          </Paged>
        </>
      )}
    </div>
  )
}
type InvitationRow = {
  id: string
  email: string
  name: string
  status: string
  expiresAt: number
  createdAt: number
  acceptedAt: number | null
}
type CreatedInvite = Pick<InvitationRow, 'id' | 'email' | 'expiresAt'> & { token: string }
const dateTime = (ms: number) =>
  new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Monterrey',
  }).format(ms)
const inviteStates: Labels = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  revoked: 'Revocada',
  expired: 'Vencida',
}
function Invitations() {
  const [busy, wait] = useState(false),
    [msg, notify] = useState(''),
    [fresh, setFresh] = useState<CreatedInvite | null>(null),
    [revision, refresh] = useState(0)
  const [show, expand] = useState(false)
  const link = fresh ? location.origin + '/invitacion#' + fresh.token : ''
  const message =
    '🏠 ¡Te invitamos a la red de asesores de Viva Casa!\n\nComparte tus propiedades, encuentra compradores y colabora con otros asesores.\n\nCrea tu cuenta con el correo que le diste a Viva Casa. El enlace es personal y vence en 72 horas.\n' +
    link
  async function revoke(row: InvitationRow) {
    if (!confirm('¿Revocar la invitación de ' + row.email + '? El enlace dejará de funcionar.')) return
    wait(true)
    notify('')
    try {
      await api('revokeInvitation', { id: row.id })
      if (fresh?.id === row.id) setFresh(null)
      refresh((v) => v + 1)
      notify('Invitación revocada.')
    } catch (e) {
      notify(error(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="invites">
      <h2>
        <UserPlus /> Invitar asesor externo
      </h2>
      {!fresh ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const email = new FormData(e.currentTarget).get('email')
            wait(true)
            notify('')
            try {
              setFresh(await api<CreatedInvite>('createInvitation', { email }))
              refresh((v) => v + 1)
            } catch (e) {
              notify(error(e))
              expand(true)
            } finally {
              wait(false)
            }
          }}
        >
          <label>
            Correo del asesor
            <input
              name="email"
              type="email"
              placeholder="nombre@correo.com"
              autoComplete="off"
              maxLength={254}
              required
            />
          </label>
          <p>Solo ese correo podrá usar el enlace. Vence en 72 horas.</p>
          <button disabled={busy}>
            {busy ? 'Un momento…' : 'Crear invitación'} <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <strong>{fresh.email}</strong>
          <p>
            Vence el {dateTime(fresh.expiresAt)}. Copia o comparte el enlace ahora. Por seguridad, se
            muestra una sola vez.
          </p>
          <div className="actions">
            <a
              className="button"
              href={'https://wa.me/?text=' + encodeURIComponent(message)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle /> Compartir por WhatsApp
            </a>
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  notify('Enlace copiado.')
                } catch {
                  notify('Selecciona y copia el enlace de abajo.')
                }
              }}
            >
              <Copy /> Copiar enlace
            </button>
          </div>
          <input
            aria-label="Enlace de invitación"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <div className="actions">
            <a href={link} target="_blank" rel="noopener noreferrer">
              Abrir registro <ArrowRight />
            </a>
            <button
              className="link"
              onClick={() => {
                setFresh(null)
                notify('')
              }}
            >
              Invitar a otro
            </button>
          </div>
        </>
      )}
      <Status msg={msg} />
      <button className="link historyToggle" aria-expanded={show} onClick={() => expand((v) => !v)}>
        {show ? 'Ocultar invitaciones' : 'Ver y revocar invitaciones'}
      </button>
      {show && (
        <Paged<InvitationRow> key={revision} action="listInvitations" empty="Aún no hay invitaciones.">
          {(r) => (
            <div className="entry" key={r.id}>
              <div>
                <span
                  className={
                    'tag ' + (r.status === 'accepted' ? 'ok' : r.status === 'pending' ? 'warn' : '')
                  }
                >
                  {inviteStates[r.status]}
                </span>
                <strong>{r.name || r.email}</strong>
                {r.name && <p>{r.email}</p>}
                <p>
                  {r.status === 'accepted' && r.acceptedAt
                    ? 'Alta ' + dateTime(r.acceptedAt)
                    : r.status === 'pending'
                      ? 'Vence ' + dateTime(r.expiresAt)
                      : 'Creada el ' + dateTime(r.createdAt)}
                </p>
              </div>
              {r.status === 'pending' && (
                <button disabled={busy} className="secondary" onClick={() => revoke(r)}>
                  Revocar
                </button>
              )}
            </div>
          )}
        </Paged>
      )}
    </section>
  )
}
function Users() {
  const [msg, notify] = useState(''),
    [busy, set] = useState(false)
  const roles: Labels = { admin: 'Administrador', advisor: 'Asesor', external: 'Externo' }
  return (
    <div className="desk">
      <h1>Usuarios</h1>
      <Invitations />
      <h2>Equipo</h2>
      <Status msg={msg} />
      <Paged<Member & { active: boolean }> action="users" empty="Sin usuarios.">
        {(r) => (
          <section className="entry" key={r.uid}>
            <div>
              {r.name}
              <p>
                {roles[r.role]} · {r.active ? 'Activo' : 'Pausado'}
              </p>
            </div>
            {r.role !== 'admin' && (
              <button
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  if (
                    !confirm(
                      (r.active ? '¿Pausar el acceso de ' : '¿Reactivar a ') +
                        r.name +
                        '? Deberá volver a iniciar sesión.',
                    )
                  )
                    return
                  set(true)
                  try {
                    await api('access', { uid: r.uid, active: !r.active })
                    location.reload()
                  } catch (e) {
                    notify(error(e))
                    set(false)
                  }
                }}
              >
                {r.active ? 'Pausar' : 'Reactivar'}
              </button>
            )}
          </section>
        )}
      </Paged>
    </div>
  )
}
export function Desk({ member }: { member: Member }) {
  if (params.get('tipo') === 'usuarios' && member.role === 'admin') return <Users />
  if (params.get('tipo') === 'documentos') return <Documents external={member.role === 'external'} />
  return <Matches admin={member.role === 'admin'} />
}
