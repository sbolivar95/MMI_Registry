import { COPY } from "@mmi/shared";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { formatCivilDate } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { Field, PatientLayout } from "./PatientLayout";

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
  const [result, setResult] = useState<LookupResult | null>(null);
  const [code, setCode] = useState("");
  const [cedula, setCedula] = useState("");
  const [complement, setComplement] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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

  return (
    <PatientLayout
      step="Paso 1 de 2"
      title="Consulte su registro"
      next="Use su cédula y el código de la foto. Después puede cambiar el día."
    >
      {error ? <p className="error" role="alert">{error}</p> : null}
      <form className="stack" onSubmit={onSubmit}>
        <Field label="Cédula de identidad">
          <input value={cedula} onChange={(event) => setCedula(event.target.value)} required />
        </Field>
        <Field label="Complemento (si tiene)">
          <input value={complement} onChange={(event) => setComplement(event.target.value)} />
        </Field>
        <Field label="Código secreto">
          <input value={code} onChange={(event) => setCode(event.target.value)} required autoComplete="off" />
        </Field>
        <button className="primary" type="submit">Buscar mi registro</button>
      </form>
      {result ? (
        <section className="stack">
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
