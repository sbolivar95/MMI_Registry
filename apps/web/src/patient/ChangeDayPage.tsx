import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { DayPicker } from "../ui/DayPicker";
import { ErrorSummary, Notice } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";

type ChangeState = {
  service_date: string;
  version: number;
  secret_code: string;
  identifier_value: string;
  identifier_complement: string;
  occupied_date?: string;
};

export function ChangeDayPage() {
  const state = useLocation().state as ChangeState | null;
  const [days, setDays] = useState<{ service_date: string; remaining: number }[]>([]);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dayError, setDayError] = useState<string | undefined>();
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!navigator.onLine) return;
    void callRpc<{ service_date: string; remaining: number }[]>("list_open_days", {}).then(setDays);
  }, []);

  if (!state) {
    return (
      <PatientLayout title="Primero consulte su registro">
        <p>Busque con su cédula para ver el registro.</p>
        <Link className="secondary choice" to="/consultar">
          Consultar registro
        </Link>
      </PatientLayout>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!state) return;
    if (!chosen) {
      setDayError("Elija un día con lugares.");
      setError(null);
      return;
    }
    setDayError(undefined);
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
      setSaved(formatCivilDate(result.service_date));
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo cambiar el día.");
    }
  }

  const summary = [dayError, error].filter((message): message is string => Boolean(message));

  return (
    <PatientLayout
      title="Cambie su día"
      next="El día anterior queda libre cuando guarda el cambio."
    >
      <p>Día actual: {formatCivilDate(state.service_date)}</p>
      <ErrorSummary messages={summary} />
      {saved ? <Notice tone="ok">El día quedó guardado: {saved} El día anterior quedó libre.</Notice> : null}
      <form className="stack" onSubmit={onSubmit} noValidate>
        <DayPicker
          days={days}
          value={chosen}
          onChange={setChosen}
          exclude={[state.service_date, state.occupied_date].filter((day): day is string => Boolean(day))}
          error={dayError}
        />
        <button className="primary" type="submit" disabled={!chosen}>
          Guardar el cambio
        </button>
      </form>
    </PatientLayout>
  );
}
