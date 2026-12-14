import { COPY, emailCopySent } from "@mmi/shared";
import { useLocation } from "react-router-dom";
import { PrintSheet } from "../ui/PrintSheet";
import { PatientLayout } from "./PatientLayout";

type Confirmation = {
  service_date?: string;
  ticket_number?: number;
  secret_code?: string | null;
  email?: string;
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

  const email = state.email?.trim();

  return (
    <PatientLayout
      step="Paso 2 de 2"
      title="Su registro está listo"
      next="Tome una foto ahora. Si sale de esta página, el código no vuelve a mostrarse."
    >
      <PrintSheet
        variant="registration"
        patientName=""
        cedula=""
        serviceDate={state.service_date}
        ticketNumber={state.ticket_number}
        secretCode={state.secret_code}
        extra={
          <>
            {email ? <p>{emailCopySent(email)}</p> : null}
            <p>{COPY.keepCode}</p>
          </>
        }
        actions={
          <button className="secondary" type="button" onClick={() => window.print()}>
            Imprimir esta página
          </button>
        }
      />
    </PatientLayout>
  );
}
