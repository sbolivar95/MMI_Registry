import { COPY, placesLeft } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { isConfigured } from "../lib/supabase";
import { Field, PatientLayout } from "./PatientLayout";

type OpenDay = { service_date: string; remaining: number };

export function RegisterPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState<OpenDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [chosen, setChosen] = useState("");

  useEffect(() => {
    if (!navigator.onLine || !isConfigured) return;
    void callRpc<OpenDay[]>("list_open_days", {}).then(setDays).catch(() => {
      setError("No pudimos cargar los días. Intente de nuevo.");
    });
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const result = await callRpc<{
        service_date: string;
        ticket_number: number;
        secret_code?: string;
      }>("register_self", {
        given_names: String(form.get("given_names") ?? ""),
        first_surname: String(form.get("first_surname") ?? ""),
        second_surname: String(form.get("second_surname") ?? ""),
        identifier_value: String(form.get("identifier_value") ?? ""),
        identifier_complement: String(form.get("identifier_complement") ?? ""),
        email: String(form.get("email") ?? ""),
        service_date: chosen,
        idempotency_key: crypto.randomUUID(),
      });
      navigate("/confirmacion", { state: result });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el registro.");
      setPending(false);
    }
  }

  return (
    <PatientLayout
      step="Paso 1 de 2"
      title="Cree su registro"
      next="Después verá su código. Tome una foto antes de salir."
    >
      {!isConfigured ? <p className="error">El registro todavía no está conectado.</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <form className="stack" onSubmit={onSubmit}>
        <Field label="Nombres">
          <input name="given_names" required autoComplete="given-name" />
        </Field>
        <Field label="Primer apellido">
          <input name="first_surname" required autoComplete="family-name" />
        </Field>
        <Field label="Segundo apellido (si tiene)">
          <input name="second_surname" autoComplete="family-name" />
        </Field>
        <Field label="Cédula de identidad">
          <input name="identifier_value" required inputMode="numeric" />
        </Field>
        <Field label="Complemento (si tiene)">
          <input name="identifier_complement" />
        </Field>
        <Field label="Correo (opcional, para recibir una copia del código)">
          <input name="email" type="email" autoComplete="email" />
        </Field>
        <fieldset className="stack">
          <legend>Elija el día</legend>
          {days.length === 0 ? <p>No hay días con lugares en este momento.</p> : null}
          {days.map((day) => (
            <label className="day-option" key={day.service_date}>
              <span>
                <strong>{formatCivilDate(day.service_date)}</strong>
                <br />
                {placesLeft(day.remaining)}
              </span>
              <input
                type="radio"
                name="service_date"
                value={day.service_date}
                checked={chosen === day.service_date}
                onChange={() => setChosen(day.service_date)}
                required
              />
            </label>
          ))}
        </fieldset>
        <button className="primary" type="submit" disabled={pending || !chosen}>
          {pending ? "Guardando…" : "Elegir este día"}
        </button>
        <p>{COPY.takePhoto}</p>
      </form>
    </PatientLayout>
  );
}
