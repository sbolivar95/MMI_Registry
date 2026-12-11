import { placesLeft } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "../lib/db";
import { formatCivilDate } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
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
    const form = new FormData(event.currentTarget);
    setError(null);
    try {
      const result = await submitMutation("register_patient", {
        given_names: String(form.get("given_names") ?? ""),
        first_surname: String(form.get("first_surname") ?? ""),
        second_surname: String(form.get("second_surname") ?? ""),
        identifier_value: String(form.get("identifier_value") ?? ""),
        identifier_complement: String(form.get("identifier_complement") ?? ""),
        email: String(form.get("email") ?? ""),
        service_date: String(form.get("service_date") ?? ""),
        ...(await deviceFields()),
      });
      if (result && typeof result === "object" && "secret_code" in result && result.secret_code) {
        setMessage(`Registro listo. Código ${String(result.secret_code)}. Imprímalo antes de salir de esta pantalla.`);
      } else {
        setMessage(navigator.onLine
          ? "El registro se guardó."
          : "El registro quedó en este dispositivo. El número oficial llegará cuando haya internet.");
      }
      event.currentTarget.reset();
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo registrar.");
    }
  }

  return (
    <section className="stack">
      <h1>Registrar paciente</h1>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {message ? <p className="banner">{message}</p> : null}
      <form className="stack" onSubmit={onSubmit}>
        <label>Nombres<input name="given_names" required /></label>
        <label>Primer apellido<input name="first_surname" required /></label>
        <label>Segundo apellido<input name="second_surname" /></label>
        <label>Cédula<input name="identifier_value" required /></label>
        <label>Complemento<input name="identifier_complement" /></label>
        <label>Correo<input name="email" type="email" /></label>
        <label>
          Día
          <select name="service_date" required defaultValue="">
            <option value="" disabled>Elija un día</option>
            {days.map((day) => (
              <option key={day.service_date} value={day.service_date}>
                {formatCivilDate(day.service_date)} · {placesLeft(Math.max(day.capacity - day.active, 0))}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" type="submit">Guardar registro</button>
      </form>
    </section>
  );
}
