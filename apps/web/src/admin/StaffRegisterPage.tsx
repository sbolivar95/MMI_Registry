import { COPY, formatSecretCode, normalizeSecretCode, placesLeft } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "../lib/db";
import { formatCivilDate } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
import {
  MedicalFields,
  personalErrors,
  PersonalFields,
  readPersonal,
  readVisit,
  toRegistrationArgs,
  visitErrors,
  type PersonalErrors,
  type VisitErrors,
} from "../ui/intake";
import { ErrorSummary, Notice } from "../ui/Notice";
import { AdminShell, RequireKey, useDeskData } from "./AdminShell";

export function StaffRegisterPage() {
  return (
    <AdminShell>
      <RequireKey permission="patients.register">
        <Form />
      </RequireKey>
    </AdminShell>
  );
}

function Form() {
  useDeskData();
  const [days, setDays] = useState<{ service_date: string; capacity: number; status: string; active: number }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<PersonalErrors & VisitErrors & { service_date?: string }>({});
  const [withoutCedula, setWithoutCedula] = useState(false);

  useEffect(() => {
    void Promise.all([db.days.toArray(), db.registrations.toArray()]).then(([allDays, registrations]) => {
      setDays(
        allDays
          .filter((day) => day.status === "open")
          .map((day) => ({
            service_date: day.service_date,
            capacity: day.capacity,
            status: day.status,
            active: registrations.filter((row) => row.service_day_id === day.id && row.status === "active").length,
          })),
      );
    });
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const personal = readPersonal(data);
    const visit = readVisit(data);
    const serviceDate = String(data.get("service_date") ?? "");
    const nextErrors: PersonalErrors & VisitErrors & { service_date?: string } = {
      ...personalErrors(personal, { requireCedula: !withoutCedula }),
      ...visitErrors(visit),
    };
    if (!serviceDate) nextErrors.service_date = "Elija un día.";
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      setError(null);
      return;
    }
    const args = toRegistrationArgs(personal, visit);
    if (!args) {
      setError("Revise los datos e intente de nuevo.");
      return;
    }
    if (withoutCedula) {
      args.identifier_value = "";
      args.identifier_complement = "";
    }
    setError(null);
    try {
      const result = await submitMutation("register_patient", {
        ...args,
        service_date: serviceDate,
        ...(await deviceFields()),
      });
      if (result && typeof result === "object" && "secret_code" in result && result.secret_code) {
        setMessage(
          `Registro listo. Código ${formatSecretCode(normalizeSecretCode(String(result.secret_code)))}. Imprímalo antes de salir de esta pantalla.`,
        );
      } else {
        setMessage(
          navigator.onLine
            ? "El registro se guardó."
            : "El registro quedó en este dispositivo. El código llegará cuando haya internet.",
        );
      }
      form.reset();
      setFormKey((key) => key + 1);
      setWithoutCedula(false);
      setFieldErrors({});
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo registrar.");
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  return (
    <section className="stack">
      <h1>Registrar paciente</h1>
      <p className="muted">
        La ficha de pre-registro termina en “¿Ha tenido?”. El examen y el informe quirúrgico los completa el médico en el hospital.
      </p>
      <ErrorSummary messages={summary} />
      {message ? <Notice tone="info">{message}</Notice> : null}
      <form
        key={formKey}
        className="desk-card stack"
        onSubmit={onSubmit}
        onInput={() => setFieldErrors((current) => (Object.values(current).some(Boolean) ? {} : current))}
        noValidate
      >
        <label className="choice-row">
          <input
            type="checkbox"
            checked={withoutCedula}
            onChange={(event) => setWithoutCedula(event.target.checked)}
          />
          {COPY.staffNoCedula}
        </label>
        <PersonalFields errors={fieldErrors} cedulaMode={withoutCedula ? "hidden" : "edit"}>
          <label className="field">
            <span className="field-label">Día</span>
            <select name="service_date" defaultValue="" aria-invalid={fieldErrors.service_date ? true : undefined}>
              <option value="" disabled>
                Elija un día
              </option>
              {days.map((day) => (
                <option key={day.service_date} value={day.service_date}>
                  {formatCivilDate(day.service_date)} · {placesLeft(Math.max(day.capacity - day.active, 0))}
                </option>
              ))}
            </select>
            {fieldErrors.service_date ? <span className="field-error">{fieldErrors.service_date}</span> : null}
          </label>
        </PersonalFields>
        <MedicalFields errors={fieldErrors} />
        <button className="primary" type="submit">
          Guardar registro
        </button>
      </form>
    </section>
  );
}
