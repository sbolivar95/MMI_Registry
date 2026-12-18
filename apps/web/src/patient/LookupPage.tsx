import { COPY } from "@mmi/shared";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { callRpc, RpcError } from "../lib/rpc";
import { Field } from "../ui/Field";
import { ErrorSummary } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";
import type { RegistrationView } from "./registration";

export function LookupPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ identifier_value?: string }>({});
  const [cedula, setCedula] = useState("");
  const [complement, setComplement] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cedula.trim()) {
      setFieldErrors({ identifier_value: "Escriba su cédula de identidad." });
      setError(null);
      return;
    }
    setFieldErrors({});
    setError(null);
    try {
      const found = await callRpc<RegistrationView>("find_registration", {
        identifier_value: cedula,
        identifier_complement: complement,
      });
      navigate("/mi-registro", { state: found });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : COPY.lookupMiss);
    }
  }

  const visitPassed = error === COPY.visitPassed;

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  return (
    <PatientLayout title="Consulte su registro" next="Después verá su registro.">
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
        <button className="primary" type="submit">
          Buscar mi registro
        </button>
        {visitPassed ? (
          <Link className="secondary choice" to="/registro">
            Crear un cupo nuevo
          </Link>
        ) : null}
      </form>
    </PatientLayout>
  );
}
