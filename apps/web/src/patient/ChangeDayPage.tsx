import { placesLeft } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { PatientLayout } from "./PatientLayout";

type ChangeState = {
  service_date: string;
  version: number;
  secret_code: string;
  identifier_value: string;
  identifier_complement: string;
};

export function ChangeDayPage() {
  const state = useLocation().state as ChangeState | null;
  const [days, setDays] = useState<{ service_date: string; remaining: number }[]>([]);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!navigator.onLine) return;
    void callRpc<{ service_date: string; remaining: number }[]>("list_open_days", {}).then(setDays);
  }, []);

  if (!state) {
    return (
      <PatientLayout title="Primero consulte su registro">
        <p>Vuelva a buscar con su cédula y su código.</p>
      </PatientLayout>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!state) return;
    setError(null);
    try {
      const result = await callRpc<{ service_date: string; ticket_number: number }>("change_registration_day", {
        identifier_value: state.identifier_value,
        identifier_complement: state.identifier_complement,
        secret_code: state.secret_code,
        service_date: chosen,
        version: state.version,
        idempotency_key: crypto.randomUUID(),
      });
      setSaved(`${formatCivilDate(result.service_date)}. Número ${result.ticket_number}.`);
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo cambiar el día.");
    }
  }

  return (
    <PatientLayout
      step="Paso 2 de 2"
      title="Cambie su día"
      next="El día anterior queda libre cuando guarda el cambio."
    >
      <p>Día actual: {formatCivilDate(state.service_date)}</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {saved ? <p>El día quedó guardado: {saved} El día anterior quedó libre.</p> : null}
      <form className="stack" onSubmit={onSubmit}>
        {days.filter((day) => day.service_date !== state.service_date).map((day) => (
          <label className="day-option" key={day.service_date}>
            <span>
              <strong>{formatCivilDate(day.service_date)}</strong>
              <br />
              {placesLeft(day.remaining)}
            </span>
            <input type="radio" name="day" required checked={chosen === day.service_date} onChange={() => setChosen(day.service_date)} />
          </label>
        ))}
        <button className="primary" type="submit" disabled={!chosen}>Guardar el cambio</button>
      </form>
    </PatientLayout>
  );
}
