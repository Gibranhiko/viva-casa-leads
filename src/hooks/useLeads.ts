import { useContacts } from './useContacts'
export interface LeadRow {
  id: string
  nombre: string
  whatsapp: string
  email: string | null
  tipoCredito: string
  zonasInteres: string[]
  usoInmueble: string
  status: string
  createdAt: Date
  [key: string]: unknown
}

export function useLeads() {
  return useContacts<LeadRow>('buy')
}
