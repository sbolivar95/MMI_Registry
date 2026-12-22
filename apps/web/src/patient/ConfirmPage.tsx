import { COPY, formatSecretCode, normalizeSecretCode } from "@mmi/shared";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { Notice } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";
import { saveWelcomeCard } from "./saveCodeCard";

type Confirmation = {
  service_date?: string;
  secret_code?: string | null;
  list_code?: string | null;
  given_names?: string;
};

export function ConfirmPage() {
  const state = (useLocation().state ?? null) as Confirmation | null;
  const [saveError, setSaveError] = useState<string | null>(null);
  if (!state?.secret_code) {
    return (
      <PatientLayout brandSize="start" title="Su código ya no está en esta página">
        <p>Si ya tomó la foto, puede cerrar esta página. Si no la tomó, pida un código nuevo en el hospital.</p>
      </PatientLayout>
    );
  }

  const name = state.given_names?.trim();
  const day = state.service_date ? formatCivilDate(state.service_date) : "";
  const listCode = state.list_code?.trim() ?? "";
  const code = formatSecretCode(normalizeSecretCode(state.secret_code));

  async function onSave() {
    setSaveError(null);
    try {
      await saveWelcomeCard({
        kicker: day ? "Lo esperamos el" : COPY.noDayYet,
        day,
        code: listCode || code,
        notes: [listCode ? `Para cambiar el día: ${code}` : COPY.takePhoto, COPY.staffWillSearch, COPY.keepCode],
      });
    } catch {
      setSaveError("No se pudo guardar el código. Tome una foto de la pantalla.");
    }
  }

  return (
    <PatientLayout
      brandSize="start"
      step="Paso 3 de 3"
      title={name ? `${name}, su registro está listo` : "Su registro está listo"}
      next="Tome una foto ahora. Si sale de esta página, el código no vuelve a mostrarse."
    >
      <section className="welcome stack">
        {day ? (
          <>
            <p className="welcome-kicker">Lo esperamos el</p>
            <p className="welcome-day">{day}</p>
          </>
        ) : (
          <p className="welcome-kicker">{COPY.noDayYet}</p>
        )}
        {listCode ? <p className="secret">{listCode}</p> : null}
        <p className="secret">{code}</p>
        <p>{COPY.takePhoto}</p>
        <p>{COPY.staffWillSearch}</p>
        <p>{COPY.keepCode}</p>
        {saveError ? <Notice>{saveError}</Notice> : null}
        <button className="secondary no-print" type="button" onClick={() => void onSave()}>
          Guardar código
        </button>
      </section>
    </PatientLayout>
  );
}
