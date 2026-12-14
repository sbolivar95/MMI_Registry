import { placesLeft } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "../lib/db";
import { formatCivilDate } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
import { identityErrors, IdentityFields, readIdentity, type IdentityErrors } from "../ui/identity";
import { ErrorSummary, Notice } from "../ui/Notice";
import { AdminShell, useDeskData } from "./AdminShell";

export function StaffRegisterPage() {
  return (
    <AdminShell>
      <Form />
    </AdminShell>
  );
}

function Form() {
  useDeskData();
  const [days, setDays] = useState<{ service_date: string; capacity: number; status: string; active: number }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<IdentityErrors & { service_date?: string }>({});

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
    const identity = readIdentity(new FormData(form));
    const serviceDate = String(new FormData(form).get("service_date") ?? "");
    const nextErrors: IdentityErrors & { service_date?: string } = identityErrors(identity);
    if (!serviceDate) nextErrors.service_date = "Elija un día.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError(null);
      return;
    }
    setError(null);
    try {
      const result = await submitMutation("register_patient", {
        ...identity,
        service_date: serviceDate,
        ...(await deviceFields()),
      });
      if (result && typeof result === "object" && "secret_code" in result && result.secret_code) {
        setMessage(`Registro listo. Código ${String(result.secret_code)}. Imprímalo antes de salir de esta pantalla.`);
      } else {
        setMessage(
          navigator.onLine
            ? "El registro se guardó."
            : "El registro quedó en este dispositivo. El número oficial llegará cuando haya internet.",
        );
      }
      form.reset();
      setFieldErrors({});
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo registrar.");
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  return (
    <section className="stack">
      <h1>Registrar paciente</h1>
      <ErrorSummary messages={summary} />
      {message ? <Notice tone="info">{message}</Notice> : null}
      <form className="desk-card stack" onSubmit={onSubmit} noValidate>
        <IdentityFields errors={fieldErrors} />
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
        <button className="primary" type="submit">
          Guardar registro
        </button>
      </form>
    </section>
  );
}
