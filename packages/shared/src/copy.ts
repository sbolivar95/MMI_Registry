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
  staffRegisterHint: 'Busque por cédula o por nombre.',
  staffPatientMiss: 'No se encontró un paciente con esos datos.',
  staffPatientList: 'Pacientes registrados',
  staffCameBefore: '¿El paciente ya vino antes?',
  staffCameBeforeYes: 'Sí, ya vino antes',
  staffCameBeforeNo: 'No, es la primera vez',
  usedMmiBefore: '¿Ha usado los servicios de MMI antes?',
  returnChartHint: 'Estos datos ya están guardados. Puede elegir el día ahora o dejarlo para después.',
  noDayYet: 'Todavía no hay día',
  noCurrentCupo: 'Sin cupo actual',
  dayOptionalHint: 'Puede guardar el registro y asignar el día después.',
  assignDay: 'Asignar día',
  assignDayHint: 'Esta persona todavía no tiene un día. Elija un día abierto.',
  assignDaySaved: 'El día quedó guardado.',
  chooseDay: 'Elegir un día',
  nextVisit: 'Siguiente cita',
  visitSheet: 'Visita',
  bookFollowUp: 'Agendar siguiente cita',
  followUpHint: 'El cupo actual se mantiene. Elija cualquier día posterior en el calendario.',
  followUpPast: 'Elija un día que no haya pasado.',
  followUpAfter: 'Elija un día posterior a la visita actual.',
  followUpSaved: 'La siguiente cita quedó guardada.',
  markAttended: 'Ya fue atendido',
  attended: 'Atendido',
  attendedSaved: 'La visita quedó marcada como atendida.',
  visitReason: 'Motivo',
  visitReasonHint: 'Escriba por qué vuelve: cirugía, control u otro.',
  visitReasonRequired: 'Escriba el motivo de la siguiente cita.',
  changeDay: 'Cambiar el día',
  daySaved: 'El día quedó guardado.',
  dayAlreadyOpen: 'Ese día ya está abierto.',
  openDayHint: 'Elija un día de hoy en adelante. Si el día ya está en la lista como cerrado, ábralo desde la tabla.',
  onlineCupoHint: 'Este cupo limita cuántas personas se registran en línea. El personal puede registrar más.',
  updateCupo: 'Actualizar',
  withoutCedula: 'Sin cédula',
  takePhoto: 'Tome una foto de este código.',
  keepCode:
    'Puede consultar su día con la cédula. Para cambiar el día necesitará este código.',
  provisionalLine:
    'Registro provisional. Vuelva a imprimir cuando haya internet para obtener el código.',
  staffWillSearch:
    'En el hospital el personal lo buscará por su nombre o su cédula.',
  staffNewCode:
    'Compártalo con el paciente. Si sale de esta pantalla, el código no vuelve a mostrarse.',
  forbidden: 'No tiene permiso para esta acción.',
  snapshotRefreshOffline: 'Se necesita internet para actualizar la copia.',
  cancelCupo: 'Cancelar cupo',
  alreadyAttended: 'Esta visita ya fue atendida.',
  confirmCancelCupo: 'Confirmo que quiero cancelar este cupo.',
  confirmDeleteAccount: 'Confirmo que quiero eliminar esta cuenta.',
  confirmDisableAccount: 'Confirmo que quiero deshabilitar esta cuenta.',
  confirmDiscardCall: 'Confirmo que quiero descartar esta acción.',
  confirmDiscardQueue: 'Confirmo que quiero borrar las acciones sin enviar.',
  cancelCupoBody:
    'El lugar queda libre. Esta acción no se puede deshacer desde esta pantalla.',
  discardCallBody:
    'Se borra de este dispositivo. Si el servidor ya la guardó, volverá en la siguiente copia.',
  discardQueueBody: 'Hay acciones sin enviar. Se borrarán de este dispositivo.',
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
  assign_visit_day: 'Asignar día',
  book_follow_up: 'Agendar siguiente cita',
  mark_attended: 'Ya fue atendido',
  staff_change_registration_day: 'Cambiar el día',
  cancel_registration: 'Cancelar cupo',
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
  if (count < 1) return 'Cupo en línea completo.'
  if (count === 1) return 'Queda 1 lugar.'
  return `Quedan ${count} lugares.`
}
