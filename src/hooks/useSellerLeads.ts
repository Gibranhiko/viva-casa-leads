import { useContacts } from './useContacts'
import type { RedFlag } from '@/types/sellerLead'
export interface SellerLeadRow {
  id: string
  nombre: string
  whatsapp: string
  email: string | null
  municipio: string
  tipoPropiedad: string | null
  situacionCredito: string | null
  urgencia: string | null
  status: string
  redFlags: RedFlag[]
  createdAt: Date
  [key: string]: unknown
}

export function useSellerLeads() {
  return useContacts<SellerLeadRow>('sell')
}
