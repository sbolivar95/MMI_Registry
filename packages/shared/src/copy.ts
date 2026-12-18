export const COPY = {
  patientOffline:
    'Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.',
  lookupMiss: 'No encontramos un registro con esos datos.',
  visitPassed: 'Ese registro ya pasó. Cree un cupo nuevo para otro día.',
  identifyMiss: 'No pudimos identificar un registro. Pida ayuda en el hospital.',
  useCedulaStep: 'Ya tiene un registro. Vuelva al paso de la cédula.',
  alreadyHasCupo: 'Ya tiene un cupo para este día.',
  noCedula: 'No tengo cédula',
  staffNoCedula: 'No tiene cédula',
  usedMmiBefore: '¿Ha usado los servicios de MMI antes?',
  returnChartHint: 'Estos datos ya están guardados. Solo elija el día.',
  withoutCedula: 'Sin cédula',
  takePhoto: 'Tome una foto de este código.',
  keepCode:
    'Para consultar o cambiar el día necesitará su cédula y este código.',
  provisionalLine:
    'Registro provisional. Vuelva a imprimir cuando haya internet para obtener el código.',
  staffWillSearch:
    'En el hospital el personal lo buscará por su nombre o su cédula.',
  staffNewCode:
    'Compártalo con el paciente. Si sale de esta pantalla, el código no vuelve a mostrarse.',
  forbidden: 'No tiene permiso para esta acción.',
  snapshotRefreshOffline: 'Se necesita internet para actualizar la copia.',
} as const

export function patientCodeMessage(groupedCode: string): string {
  return `Su código de registro es ${groupedCode}. ${COPY.keepCode}`
}

/** Opens WhatsApp with the code filled in. An 8-digit Bolivia mobile is sent to that number; any other value lets staff pick the chat. */
export function whatsappShareUrl(message: string, phone?: string | null): string {
  const text = encodeURIComponent(message)
  const digits = (phone ?? '').replace(/\D/g, '')
  const local = digits.startsWith('591') ? digits.slice(3) : digits.replace(/^0+/, '')
  const withCountry = /^\d{8}$/.test(local) ? `591${local}` : ''
  return withCountry ? `https://wa.me/${withCountry}?text=${text}` : `https://wa.me/?text=${text}`
}

export const ACTION_LABELS: Record<string, string> = {
  register_patient: 'Registrar paciente',
  cancel_registration: 'Cancelar registro',
  reissue_secret_code: 'Emitir un código nuevo',
  open_service_day: 'Abrir un día',
  close_service_day: 'Cerrar un día',
  set_capacity: 'Cambiar el cupo',
  record_patient_view: 'Abrir ficha del paciente',
}

export function actionLabel(rpcName: string): string {
  return ACTION_LABELS[rpcName] ?? rpcName
}

export function snapshotMiss(when: string): string {
  return `No está en la copia de este dispositivo. Conéctese a internet para buscar en el registro completo. La copia es del ${when}.`
}

export function freshnessLabel(when: string): string {
  return `Datos al ${when}`
}

export function placesLeft(count: number): string {
  if (count === 1) return 'Queda 1 lugar.'
  return `Quedan ${count} lugares.`
}
