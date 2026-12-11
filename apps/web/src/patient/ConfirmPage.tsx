import { COPY } from "@mmi/shared";
import { useLocation } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { PatientLayout } from "./PatientLayout";

type Confirmation = {
  service_date?: string;
  ticket_number?: number;
  secret_code?: string | null;
};

export function ConfirmPage() {
  const state = (useLocation().state ?? null) as Confirmation | null;
  if (!state?.secret_code || !state.service_date || !state.ticket_number) {
    return (
      <PatientLayout title="Su código ya no está en esta página">
        <p>Si ya tomó la foto, puede cerrar esta página. Si no la tomó, pida un código nuevo en el hospital.</p>
      </PatientLayout>
    );
  }

  return (
    <PatientLayout
      step="Paso 2 de 2"
      title="Su registro está listo"
      next="Tome una foto ahora. Si sale de esta página, el código no vuelve a mostrarse."
    >
      <div className="sheet stack">
        <p>Día: {formatCivilDate(state.service_date)}</p>
        <p>Número: {state.ticket_number}</p>
        <p className="secret">{state.secret_code}</p>
        <p>{COPY.takePhoto}</p>
        <p>{COPY.staffWillSearch}</p>
        <p>Para consultar o cambiar el día necesitará su cédula y este código.</p>
      </div>
      <p className="no-print">
        <button className="secondary" type="button" onClick={() => window.print()}>
          Imprimir esta página
        </button>
      </p>
    </PatientLayout>
  );
}
