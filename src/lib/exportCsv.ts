import type { LeadRow } from '@/hooks/useLeads'
import type { SellerLeadRow } from '@/hooks/useSellerLeads'
import { api } from './api'
import { failed } from './contacts'

function cell(v: unknown) {
  let s = String(v ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .trim()
  if (/^[=+@-]/.test(s)) s = "'" + s
  return '"' + s.replaceAll('"', '""') + '"'
}
async function summary(kind: string, rows: (LeadRow | SellerLeadRow)[]) {
  try {
    await api('export', { kind })
    const table = [
      ['Fecha', 'Estado', 'Municipio', 'Precio MXN'],
      ...rows
        .filter((x) => !x.archived)
        .map((x) => [
          x.createdAt.toLocaleDateString('es-MX'),
          x.status,
          x.municipio ?? x.zonasInteres,
          x.precioPedido ?? x.presupuestoMax,
        ]),
    ]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(['\uFEFF' + table.map((r) => r.map(cell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    )
    a.download = 'resumen-' + kind + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  } catch {
    failed()
  }
}
export const exportToCSV = (rows: LeadRow[]) => summary('buy', rows)
export const exportSellerToCSV = (rows: SellerLeadRow[]) => summary('sell', rows)
