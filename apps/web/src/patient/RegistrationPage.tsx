import { COPY } from "@mmi/shared";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { formatCivilDate, fullName, identityLabel } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { Field } from "../ui/Field";
import { IntakeSummary } from "../ui/intake";
import { ErrorSummary } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";
import { displayedVisitReason, type RegistrationView } from "./registration";

export function RegistrationPage() {
  const navigate = useNavigate();
  const initial = (useLocation().state ?? null) as RegistrationView | null;
  const [record, setRecord] = useState<RegistrationView | null>(initial);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mayPrint, setMayPrint] = useState(false);

  useEffect(() => {
    if (!mayPrint) return;
    window.print();
    setMayPrint(false);
  }, [mayPrint]);

  if (!record) {
    return (
      <PatientLayout title="Primero consulte su registro">
        <p>Busque con su cédula para ver el registro.</p>
        <Link className="secondary choice" to="/consultar">
          Consultar registro
        </Link>
      </PatientLayout>
    );
  }

  async function unlock(): Promise<RegistrationView | null> {
    if (!record) return null;
    if (!code.trim()) {
      setCodeError("Escriba el código de la foto.");
      setError(null);
      return null;
    }
    setCodeError(undefined);
    setError(null);
    setBusy(true);
    try {
      const checked = await callRpc<RegistrationView>("lookup_registration", {
        identifier_value: record.identifier_value,
        identifier_complement: record.identifier_complement,
        secret_code: code,
      });
      setRecord(checked);
      return checked;
    } catch (caught) {
      const rejected = caught instanceof RpcError && caught.code === "not_found";
      setError(rejected ? "Revise el código de la foto." : caught instanceof RpcError ? caught.message : COPY.lookupMiss);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onPrint() {
    const checked = await unlock();
    if (checked) setMayPrint(true);
  }

  async function onChangeDay() {
    const checked = await unlock();
    if (!checked) return;
    navigate("/cambiar", {
      state: {
        ...checked,
        secret_code: code.trim(),
        identifier_value: checked.identifier_value,
        identifier_complement: checked.identifier_complement,
        service_date: checked.next_service_date ?? checked.service_date,
        version: checked.next_version ?? checked.version,
        occupied_date: checked.next_service_date ? checked.service_date : undefined,
      },
    });
  }

  const summary = [codeError, error].filter((message): message is string => Boolean(message));
  const reason = displayedVisitReason(record);

  return (
    <PatientLayout wide title="Su registro" next="Para imprimir o cambiar el día, escriba el código de la foto.">
      <section className={mayPrint ? "stack" : "stack print-locked"}>
        <h2>{fullName(record)}</h2>
        <p>Cédula: {identityLabel(record.identifier_value, record.identifier_complement)}</p>
        <p>Día: {formatCivilDate(record.service_date)}</p>
        {record.next_service_date ? (
          <p>
            {COPY.nextVisit}: {formatCivilDate(record.next_service_date)}
          </p>
        ) : null}
        {reason ? (
          <p>
            {COPY.visitReason}: {reason}
          </p>
        ) : null}
        {record.chart?.birth_date ? <IntakeSummary chart={record.chart} /> : null}
      </section>
      <div className="stack no-print">
        <ErrorSummary messages={summary} />
        <Field label="Código secreto" hint="Seis números. Hace falta para imprimir o cambiar el día." error={codeError}>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={codeError ? true : undefined}
          />
        </Field>
        <button className="secondary" type="button" disabled={busy} onClick={() => void onPrint()}>
          Imprimir
        </button>
        <button className="secondary" type="button" disabled={busy} onClick={() => void onChangeDay()}>
          Cambiar el día
        </button>
        <Link className="secondary choice" to="/consultar">
          Consultar otro registro
        </Link>
      </div>
    </PatientLayout>
  );
}
