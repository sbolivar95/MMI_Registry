import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { callRpc, RpcError } from "../lib/rpc";
import { isConfigured } from "../lib/supabase";
import { DayPicker, type OpenDay } from "../ui/DayPicker";
import { ErrorSummary, Notice } from "../ui/Notice";
import { identityErrors, IdentityFields, readIdentity, type IdentityErrors } from "../ui/identity";
import { PatientLayout } from "./PatientLayout";

export function RegisterPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState<OpenDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<IdentityErrors & { service_date?: string }>({});
  const [pending, setPending] = useState(false);
  const [chosen, setChosen] = useState("");

  useEffect(() => {
    if (!navigator.onLine || !isConfigured) return;
    void callRpc<OpenDay[]>("list_open_days", {})
      .then(setDays)
      .catch(() => {
        setError("No pudimos cargar los días. Intente de nuevo.");
      });
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine) return;
    const identity = readIdentity(new FormData(event.currentTarget));
    const nextErrors: IdentityErrors & { service_date?: string } = identityErrors(identity);
    if (!chosen) nextErrors.service_date = "Elija un día con lugares.";
    setFieldErrors(nextErrors);
    const messages = Object.values(nextErrors).filter(Boolean);
    if (messages.length > 0) {
      setError(null);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await callRpc<{
        service_date: string;
        ticket_number: number;
        secret_code?: string;
      }>("register_self", {
        ...identity,
        service_date: chosen,
        idempotency_key: crypto.randomUUID(),
      });
      navigate("/confirmacion", { state: { ...result, email: identity.email.trim() } });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el registro.");
      setPending(false);
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  return (
    <PatientLayout
      step="Paso 1 de 2"
      title="Cree su registro"
      next="Después verá su código. Tome una foto antes de salir."
    >
      {!isConfigured ? <Notice>El registro todavía no está conectado.</Notice> : null}
      <ErrorSummary messages={summary} />
      <form className="stack" onSubmit={onSubmit} noValidate>
        <IdentityFields errors={fieldErrors} />
        <DayPicker days={days} value={chosen} onChange={setChosen} error={fieldErrors.service_date} />
        <button className="primary" type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Elegir este día"}
        </button>
      </form>
    </PatientLayout>
  );
}
