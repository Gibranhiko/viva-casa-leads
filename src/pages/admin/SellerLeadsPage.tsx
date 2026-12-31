import { useState, useMemo, useEffect } from 'react'
import { useSellerLeads } from '@/hooks/useSellerLeads'
import { useNavigate } from 'react-router'
import imagotipo from '@/assets/imagotipo.png'
import { exportSellerToCSV } from '@/lib/exportCsv'
import { MUNICIPIOS_MTY, MUNICIPIO_LABELS } from '@/lib/municipios'
import { AdminMenu } from '@/components/admin/AdminMenu'
import type { RedFlag } from '@/types/sellerLead'
import { AlertTriangle, Star } from 'lucide-react'

const STATUS_COLORS: Record<string, string> = {
  nuevo: 'bg-blue-100 text-blue-700',
  contactado: 'bg-yellow-100 text-yellow-700',
  en_proceso: 'bg-purple-100 text-purple-700',
  cerrado: 'bg-green-100 text-green-700',
  descartado: 'bg-gray-100 text-gray-500',
}

const STATUS_LABELS: Record<string, string> = {
  nuevo: 'Nuevo',
  contactado: 'Contactado',
  en_proceso: 'En proceso',
  cerrado: 'Cerrado',
  descartado: 'Descartado',
}

const CREDITO_LABELS: Record<string, string> = {
  libre: 'Sin hipoteca',
  infonavit_activo: 'INFONAVIT activo',
  banco: 'Hipoteca banco',
  infonavit_pagado: 'INFONAVIT pagado',
  no_se: 'No sabe',
}

function RedFlagsCell({ flags }: { flags: RedFlag[] }) {
  const cesion = flags.includes('cesion_infonavit_interes')
  const warningCount = flags.filter((f) => f !== 'cesion_infonavit_interes').length

  if (flags.length === 0) {
    return <span className="text-xs text-gray-300">—</span>
  }

  return (
    <div className="flex items-center gap-1.5">
      {warningCount > 0 && (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium
          ${warningCount >= 3 ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}
        >
          <AlertTriangle size={11} /> {warningCount}
        </span>
      )}
      {cesion && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
          <Star size={11} /> Cesión
        </span>
      )}
    </div>
  )
}

export function SellerLeadsPage() {
  const { leads, loading, loadingMore, hasMore, loadInitial, loadMore } = useSellerLeads()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [filterMunicipios, setFilterMunicipios] = useState<string[]>([])
  const [filterCredito, setFilterCredito] = useState('')

  useEffect(() => {
    void Promise.resolve().then(loadInitial)
  }, [loadInitial])

  const toggleMunicipio = (m: string) =>
    setFilterMunicipios((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]))

  const filtered = useMemo(() => {
    let result = leads
    if (filterMunicipios.length > 0)
      result = result.filter((l) => filterMunicipios.includes(l.municipio))
    if (filterCredito) result = result.filter((l) => l.situacionCredito === filterCredito)
    if (search) result = result.filter((l) => l.nombre.toLowerCase().includes(search.toLowerCase()))
    return result
  }, [leads, filterMunicipios, filterCredito, search])

  const resetFilters = () => {
    setFilterMunicipios([])
    setFilterCredito('')
    setSearch('')
  }

  const hasFilters = filterMunicipios.length > 0 || filterCredito || search
  const selectClass =
    'border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-orange-400 bg-white'

  return (
    <div className="admin-list min-h-screen bg-gray-50">
      {/* Header */}
      <div className="admin-nav bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src={imagotipo} alt="Viva Casa" className="h-8 object-contain" />
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            <button
              onClick={() => navigate('/admin')}
              className="px-3 py-1.5 text-xs font-medium rounded-md text-gray-500 hover:text-gray-700 transition-colors"
            >
              Compradores
            </button>
            <button className="px-3 py-1.5 text-xs font-medium rounded-md bg-white text-orange-600 shadow-sm">
              Vendedores
            </button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <a className="text-sm font-semibold text-teal-800" href="/equipo?tipo=sell">
            Seguimiento
          </a>
          <AdminMenu />
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Barra superior */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm text-gray-500">
            {leads.length} cargados · {filtered.length} mostrados
          </span>
          <button
            onClick={() => exportSellerToCSV(filtered)}
            className="text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium px-3 py-2 rounded-lg transition-colors"
          >
            CSV sin contactos
          </button>
        </div>

        {/* Filtros */}
        <div className="admin-filters flex flex-col gap-3 mb-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar por nombre"
              placeholder="Buscar por nombre"
              className="flex-1 min-w-0 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-orange-400"
            />
            <select
              aria-label="Filtrar por crédito"
              value={filterCredito}
              onChange={(e) => setFilterCredito(e.target.value)}
              className={selectClass}
            >
              <option value="">Todo crédito</option>
              {Object.entries(CREDITO_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button onClick={resetFilters} className="text-sm text-orange-500 underline px-1 shrink-0">
                Limpiar
              </button>
            )}
          </div>

          {/* Municipios multiselect chips */}
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-teal-800 py-3">
              Filtrar por municipio · {filterMunicipios.length || 'Todos'}
            </summary>
            <div className="flex flex-wrap gap-1.5">
              {MUNICIPIOS_MTY.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => toggleMunicipio(value)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-all
                  ${
                    filterMunicipios.includes(value)
                      ? 'bg-orange-500 border-orange-500 text-white'
                      : 'bg-white border-gray-200 text-gray-600 hover:border-orange-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </details>
        </div>
        {/* Tabla */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">Cargando leads...</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center text-gray-400">No hay leads con esos filtros</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Nombre</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">WhatsApp</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Municipio</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Crédito</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Urgencia</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Alertas</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-500">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((lead, i) => (
                    <tr
                      key={lead.id}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.currentTarget === e.target) e.currentTarget.click()
                      }}
                      onClick={() => navigate(`/admin/vendedores/${lead.id}`)}
                      className={`border-b border-gray-100 cursor-pointer hover:bg-orange-50 transition-colors
                        ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}
                    >
                      <td data-label="Nombre" className="px-4 py-3 font-medium text-gray-900">
                        {lead.archived ? '[Archivado] ' : ''}
                        {lead.nombre}
                      </td>
                      <td data-label="WhatsApp" className="px-4 py-3 text-gray-600">
                        {lead.whatsapp}
                      </td>
                      <td data-label="Municipio" className="px-4 py-3 text-gray-500">
                        {MUNICIPIO_LABELS[lead.municipio] ?? lead.municipio ?? '—'}
                      </td>
                      <td data-label="Crédito" className="px-4 py-3 text-gray-500 text-xs">
                        {lead.situacionCredito
                          ? (CREDITO_LABELS[lead.situacionCredito] ?? lead.situacionCredito)
                          : '—'}
                      </td>
                      <td data-label="Urgencia" className="px-4 py-3 text-gray-500 text-xs">
                        {lead.urgencia ?? '—'}
                      </td>
                      <td data-label="Alertas" className="px-4 py-3">
                        <span className="text-xs">{String(lead.reviewState || 'Por revisar')}</span>
                        {lead.redFlags.length > 0 && <RedFlagsCell flags={lead.redFlags} />}
                      </td>
                      <td data-label="Estado" className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[lead.status] ?? 'bg-gray-100 text-gray-500'}`}
                        >
                          {STATUS_LABELS[lead.status] ?? lead.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {hasMore && !loading && (
          <div className="flex flex-col items-center gap-1 mt-4">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 font-medium px-6 py-2.5 rounded-xl text-sm transition-colors disabled:opacity-50"
            >
              {loadingMore ? 'Cargando...' : 'Cargar más leads'}
            </button>
            <p className="text-xs text-gray-400">{leads.length} leads cargados</p>
          </div>
        )}
      </div>
    </div>
  )
}
