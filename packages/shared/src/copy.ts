export const COPY = {
  patientOffline:
    "Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.",
  lookupMiss: "No encontramos un registro con esos datos.",
  takePhoto: "Tome una foto de este código.",
  provisionalLine:
    "Número provisional. Vuelva a imprimir cuando haya internet para obtener el número oficial y el código.",
  staffWillSearch: "En el hospital el personal lo buscará por su nombre o su cédula.",
} as const;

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
