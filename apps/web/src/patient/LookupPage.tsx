import { COPY } from "@mmi/shared";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { Field } from "../ui/Field";
import { ErrorSummary } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";

type LookupResult = {
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  service_date: string;
  ticket_number: number;
  version: number;
  registration_id: string;
};

export function LookupPage() {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ identifier_value?: string; secret_code?: string }>({});
  const [result, setResult] = useState<LookupResult | null>(null);
  const [code, setCode] = useState("");
  const [cedula, setCedula] = useState("");
  const [complement, setComplement] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: { identifier_value?: string; secret_code?: string } = {};
    if (!cedula.trim()) nextErrors.identifier_value = "Escriba su cédula de identidad.";
    if (!code.trim()) nextErrors.secret_code = "Escriba el código de la foto.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError(null);
      setResult(null);
      return;
    }
    setError(null);
    try {
      const found = await callRpc<LookupResult>("lookup_registration", {
        identifier_value: cedula,
        identifier_complement: complement,
        secret_code: code,
      });
      setResult(found);
    } catch (caught) {
      setResult(null);
      setError(caught instanceof RpcError ? caught.message : COPY.lookupMiss);
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  return (
    <PatientLayout
      step="Paso 1 de 2"
      title="Consulte su registro"
      next="Use su cédula y el código de la foto. Después puede cambiar el día."
    >
      <ErrorSummary messages={summary} />
      <form className="stack" onSubmit={onSubmit} noValidate>
        <Field label="Cédula de identidad" error={fieldErrors.identifier_value}>
          <input
            value={cedula}
            onChange={(event) => setCedula(event.target.value)}
            aria-invalid={fieldErrors.identifier_value ? true : undefined}
          />
        </Field>
        <Field label="Complemento (si tiene)">
          <input value={complement} onChange={(event) => setComplement(event.target.value)} />
        </Field>
        <Field label="Código secreto" error={fieldErrors.secret_code}>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            aria-invalid={fieldErrors.secret_code ? true : undefined}
          />
        </Field>
        <button className="primary" type="submit">
          Buscar mi registro
        </button>
      </form>
      {result ? (
        <section className="desk-card stack">
          <h2>Su día</h2>
          <p>{formatCivilDate(result.service_date)}</p>
          <p>Número: {result.ticket_number}</p>
          <Link
            className="secondary choice"
            to="/cambiar"
            state={{ ...result, secret_code: code, identifier_value: cedula, identifier_complement: complement }}
          >
            Cambiar el día
          </Link>
        </section>
      ) : null}
    </PatientLayout>
  );
}
