export const COPY = {
  patientOffline:
    "Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.",
  lookupMiss: "No encontramos un registro con esos datos.",
  takePhoto: "Tome una foto de este código.",
  keepCode:
    "Para consultar o cambiar el día necesitará su cédula y este código.",
  provisionalLine:
    "Número provisional. Vuelva a imprimir cuando haya internet para obtener el número oficial y el código.",
  staffWillSearch: "En el hospital el personal lo buscará por su nombre o su cédula.",
  historyNeedsInternet:
    "El historial completo necesita internet. Aquí solo verá lo que este dispositivo todavía no envió.",
} as const;

export const ACTION_LABELS: Record<string, string> = {
  register_patient: "Registrar paciente",
  cancel_registration: "Cancelar registro",
  reissue_secret_code: "Emitir un código nuevo",
  open_service_day: "Abrir un día",
  close_service_day: "Cerrar un día",
  set_capacity: "Cambiar el cupo",
  record_patient_view: "Abrir ficha del paciente",
};

export function actionLabel(rpcName: string): string {
  return ACTION_LABELS[rpcName] ?? rpcName;
}

export function emailCopySent(email: string): string {
  return `También enviamos una copia a ${email}.`;
}

export function snapshotMiss(when: string): string {
  return `No está en la copia de este dispositivo. Conéctese a internet para buscar en el registro completo. La copia es del ${when}.`;
}

export function freshnessLabel(when: string): string {
  return `Datos al ${when}`;
}

export function placesLeft(count: number): string {
  if (count === 1) return "Queda 1 lugar.";
  return `Quedan ${count} lugares.`;
}
