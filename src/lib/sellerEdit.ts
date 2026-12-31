export interface SellerLeadEditable {
  nombre: string
  whatsapp: string
  email: string | null
  municipio: string
  fraccionamiento: string
  calle: string
  cp: string
  tipoPropiedad: string | null
  recamaras: string | null
  banos: string | null
  m2Construccion: string | null
  antiguedad: string | null
  ocupacion: string | null
  luzEstado: string | null
  aguaEstado: string | null
  gasEstado: string | null
  predialAlCorriente: string | null
  cuotasCondominio: string | null
  estadoCivil: string | null
  tieneEscrituras: string | null
  numeroDuenos: string | null
  duenosDisponibles: string | null
  situacionCredito: string | null
  cesionInfonvitInteres: boolean | null
  cancelacionInfonvitRegistrada: string | null
  precioPedido: number | null
  urgencia: string | null
  comentarios: string | null
  fotoPaths: string[]
  redFlags: string[]
}
