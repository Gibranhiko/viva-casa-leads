import type { RedFlag } from '@/types/sellerLead'
export function calcularRedFlags(data: Record<string, unknown>): RedFlag[] {
  const flags: RedFlag[] = []

  if (data.condicionFisica === 'deteriorada') flags.push('propiedad_deteriorada')

  if (data.ocupacion === 'invadida') flags.push('propiedad_invadida')
  if (data.ocupacion === 'rentada') flags.push('inquilinos_presentes')

  if (data.luzEstado === 'inactivo') flags.push('cfe_inactivo')
  if (
    data.luzEstado === 'adeudo' ||
    data.aguaEstado === 'adeudo' ||
    data.gasEstado === 'adeudo' ||
    data.aguaEstado === 'inactivo' // agua cortada = probable adeudo SADM/SAPASA
  )
    flags.push('servicios_con_adeudo')
  if (data.predialAlCorriente === 'no' || data.predialAlCorriente === 'no_se')
    flags.push('predial_insoluto')

  if (data.estadoCivil === 'divorciado') flags.push('estado_civil_divorciado')

  if (data.tieneEscrituras === 'otro_nombre') flags.push('escrituras_otro_nombre')
  if (data.tieneEscrituras === 'no_tiene') flags.push('sin_escrituras')
  if (data.numeroDuenos === 'pareja' || data.numeroDuenos === 'varios' || data.numeroDuenos === 'no_se')
    flags.push('multiple_duenos')
  if (data.duenosDisponibles === 'alguno_no') flags.push('duenos_no_disponibles')
  if (data.duenosDisponibles === 'fallecido') flags.push('intestado')

  if (data.situacionCredito === 'banco' || data.situacionCredito === 'no_se')
    flags.push('hipoteca_activa')
  if (data.cesionInfonvitInteres === true) flags.push('cesion_infonavit_interes')
  if (data.cancelacionInfonvitRegistrada === 'no') flags.push('cancelacion_infonavit_pendiente')

  if (data.cuotasCondominio === 'con_adeudo') flags.push('cuotas_condominio_adeudo')

  return flags
}
