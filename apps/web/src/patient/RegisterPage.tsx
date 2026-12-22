import { bookReturnVisitArgs, COPY, registerSelfArgs } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatCivilDate, fullName } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { isConfigured } from "../lib/supabase";
import { DayPicker, type OpenDay } from "../ui/DayPicker";
import { Field } from "../ui/Field";
import {
  IntakeSummary,
  MedicalFields,
  personalErrors,
  PersonalFields,
  readPersonal,
  readVisit,
  toRegistrationArgs,
  visitErrors,
  type PersonalErrors,
  type VisitErrors,
} from "../ui/intake";
import { ErrorSummary, Notice } from "../ui/Notice";
import { PatientLayout } from "./PatientLayout";
import { asRegistrationView, displayedVisitReason, type IdentifyResult } from "./registration";

type FieldErrors = PersonalErrors & VisitErrors & { service_date?: string; birth_date?: string };

type Step =
  | { kind: "cedula" }
  | { kind: "prior" }
  | { kind: "name" }
  | { kind: "form"; noCedula: boolean; identifier_value: string; identifier_complement: string }
  | { kind: "upcoming"; view: IdentifyResult; byName: boolean }
  | { kind: "returning"; view: IdentifyResult; byName: boolean };

export function RegisterPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState<OpenDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [chosen, setChosen] = useState("");
  const [step, setStep] = useState<Step>({ kind: "cedula" });
  const [cedula, setCedula] = useState("");
  const [complement, setComplement] = useState("");
  const [givenNames, setGivenNames] = useState("");
  const [firstSurname, setFirstSurname] = useState("");
  const [secondSurname, setSecondSurname] = useState("");
  const [birthDate, setBirthDate] = useState("");

  useEffect(() => {
    if (!navigator.onLine || !isConfigured) return;
    void callRpc<OpenDay[]>("list_open_days", {})
      .then(setDays)
      .catch(() => {
        setError("No pudimos cargar los días. Intente de nuevo.");
      });
  }, []);

  function clearFieldErrors() {
    setFieldErrors((current) => (Object.values(current).some(Boolean) ? {} : current));
  }

  function resetErrors() {
    setError(null);
    setFieldErrors({});
  }

  function applyIdentify(found: IdentifyResult, byName: boolean) {
    if (found.status === "upcoming") {
      setStep({ kind: "upcoming", view: found, byName });
      return;
    }
    setStep({ kind: "returning", view: found, byName });
  }

  async function onCedula(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine) return;
    if (!cedula.trim()) {
      setFieldErrors({ identifier_value: "Escriba su cédula de identidad." });
      setError(null);
      return;
    }
    resetErrors();
    setPending(true);
    try {
      const found = await callRpc<IdentifyResult>("identify_patient", {
        identifier_value: cedula,
        identifier_complement: complement,
      });
      if (found.status === "unknown") {
        setStep({
          kind: "form",
          noCedula: false,
          identifier_value: cedula.trim(),
          identifier_complement: complement.trim(),
        });
        return;
      }
      applyIdentify(found, false);
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : COPY.lookupMiss);
    } finally {
      setPending(false);
    }
  }

  async function onName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine) return;
    const nextErrors: FieldErrors = {};
    if (!givenNames.trim()) nextErrors.given_names = "Escriba los nombres.";
    if (!firstSurname.trim()) nextErrors.first_surname = "Escriba el primer apellido.";
    if (!birthDate) nextErrors.birth_date = "Escriba la fecha de nacimiento.";
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      setError(null);
      return;
    }
    resetErrors();
    setPending(true);
    try {
      const found = await callRpc<IdentifyResult>("identify_patient_by_name", {
        given_names: givenNames,
        first_surname: firstSurname,
        second_surname: secondSurname,
        birth_date: birthDate,
      });
      applyIdentify(found, true);
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : COPY.identifyMiss);
    } finally {
      setPending(false);
    }
  }

  async function onSubmitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine || step.kind !== "form") return;
    const data = new FormData(event.currentTarget);
    const personal = readPersonal(data);
    const visit = readVisit(data);
    const nextErrors: FieldErrors = {
      ...personalErrors(personal, { requireCedula: !step.noCedula }),
      ...visitErrors(visit),
    };
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      setError(null);
      return;
    }
    const args = toRegistrationArgs(personal, visit);
    if (!args) {
      setError("Revise los datos e intente de nuevo.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const payload = registerSelfArgs.parse({
        ...args,
        identifier_value: step.noCedula ? "" : args.identifier_value,
        identifier_complement: step.noCedula ? "" : args.identifier_complement,
        service_date: chosen || null,
        idempotency_key: crypto.randomUUID(),
      });
      const result = await callRpc<{
        service_date: string;
        ticket_number: number;
        secret_code?: string;
        list_code?: string | null;
      }>("register_self", payload);
      navigate("/confirmacion", {
        state: { ...result, given_names: personal.given_names },
      });
    } catch (caught) {
      const message = caught instanceof RpcError ? caught.message : "No se pudo guardar el registro.";
      setError(caught instanceof RpcError && caught.code === "already_exists" ? COPY.useCedulaStep : message);
      setPending(false);
    }
  }

  async function onBookReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!navigator.onLine || step.kind !== "returning") return;
    if (!chosen) {
      setFieldErrors({ service_date: "Elija un día con lugares." });
      setError(null);
      return;
    }
    resetErrors();
    setPending(true);
    try {
      const payload = bookReturnVisitArgs.parse({
        identifier_value: step.byName ? "" : step.view.identifier_value ?? cedula,
        identifier_complement: step.byName ? "" : step.view.identifier_complement ?? complement,
        given_names: step.byName ? step.view.given_names ?? givenNames : "",
        first_surname: step.byName ? step.view.first_surname ?? firstSurname : "",
        second_surname: step.byName ? step.view.second_surname ?? secondSurname : "",
        birth_date: step.byName ? step.view.birth_date ?? birthDate : null,
        service_date: chosen,
        idempotency_key: crypto.randomUUID(),
      });
      const result = await callRpc<{
        service_date: string;
        ticket_number: number;
        secret_code?: string;
        list_code?: string | null;
      }>("book_return_visit", payload);
      navigate("/confirmacion", {
        state: { ...result, given_names: step.view.given_names },
      });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el registro.");
      setPending(false);
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((message): message is string => Boolean(message));

  if (step.kind === "cedula") {
    return (
      <PatientLayout step="Paso 1 de 3" title="Cree su registro" next="Después completamos su ficha o buscamos la que ya tiene.">
        {!isConfigured ? <Notice>El registro todavía no está conectado.</Notice> : null}
        <ErrorSummary messages={summary} />
        <form className="stack" onSubmit={(event) => void onCedula(event)} noValidate>
          <Field label="Cédula de identidad" error={fieldErrors.identifier_value}>
            <input
              value={cedula}
              onChange={(event) => setCedula(event.target.value)}
              inputMode="numeric"
              aria-invalid={fieldErrors.identifier_value ? true : undefined}
            />
          </Field>
          <Field label="Complemento (si tiene)">
            <input value={complement} onChange={(event) => setComplement(event.target.value)} />
          </Field>
          <div className="form-actions">
            <button className="primary" type="submit" disabled={pending}>
              {pending ? "Buscando…" : "Continuar"}
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => {
                resetErrors();
                setStep({ kind: "prior" });
              }}
            >
              {COPY.noCedula}
            </button>
          </div>
        </form>
      </PatientLayout>
    );
  }

  if (step.kind === "prior") {
    return (
      <PatientLayout step="Paso 1 de 3" title="Cree su registro" next="Diga si ya vino antes, para no crear un registro doble.">
        <ErrorSummary messages={summary} />
        <fieldset>
          <legend>{COPY.usedMmiBefore}</legend>
          <div className="stack">
            <button
              className="primary"
              type="button"
              onClick={() => setStep({ kind: "name" })}
            >
              Sí, ya vine antes
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() =>
                setStep({
                  kind: "form",
                  noCedula: true,
                  identifier_value: "",
                  identifier_complement: "",
                })
              }
            >
              No, es la primera vez
            </button>
          </div>
        </fieldset>
      </PatientLayout>
    );
  }

  if (step.kind === "name") {
    return (
      <PatientLayout
        step="Paso 1 de 3"
        title="Busque su registro"
        next="Escriba el nombre completo y la fecha de nacimiento."
      >
        <ErrorSummary messages={summary} />
        <form className="stack" onSubmit={(event) => void onName(event)} noValidate>
          <Field label="Nombres" error={fieldErrors.given_names}>
            <input
              value={givenNames}
              onChange={(event) => setGivenNames(event.target.value)}
              autoComplete="given-name"
              aria-invalid={fieldErrors.given_names ? true : undefined}
            />
          </Field>
          <Field label="Primer apellido" error={fieldErrors.first_surname}>
            <input
              value={firstSurname}
              onChange={(event) => setFirstSurname(event.target.value)}
              autoComplete="family-name"
              aria-invalid={fieldErrors.first_surname ? true : undefined}
            />
          </Field>
          <Field label="Segundo apellido (si tiene)">
            <input
              value={secondSurname}
              onChange={(event) => setSecondSurname(event.target.value)}
              autoComplete="family-name"
            />
          </Field>
          <Field label="Fecha de nacimiento" error={fieldErrors.birth_date}>
            <input
              type="date"
              value={birthDate}
              onChange={(event) => setBirthDate(event.target.value)}
              autoComplete="bday"
              aria-invalid={fieldErrors.birth_date ? true : undefined}
            />
          </Field>
          <div className="form-actions">
            <button className="primary" type="submit" disabled={pending}>
              {pending ? "Buscando…" : "Continuar"}
            </button>
          </div>
        </form>
      </PatientLayout>
    );
  }

  if (step.kind === "upcoming") {
    const record = asRegistrationView(step.view);
    return (
      <PatientLayout wide title="Ya tiene un cupo" next="No se toma un segundo lugar.">
        <Notice tone="info">{COPY.alreadyHasCupo}</Notice>
        {step.view.given_names ? <h2>{fullName({
          given_names: step.view.given_names,
          first_surname: step.view.first_surname ?? "",
          second_surname: step.view.second_surname,
        })}</h2> : null}
        {step.view.service_date ? <p>Día: {formatCivilDate(step.view.service_date)}</p> : null}
        {step.view.next_service_date ? (
          <p>
            {COPY.nextVisit}: {formatCivilDate(step.view.next_service_date)}
          </p>
        ) : null}
        {displayedVisitReason(step.view) ? (
          <p>
            {COPY.visitReason}: {displayedVisitReason(step.view)}
          </p>
        ) : null}
        {step.view.chart ? <IntakeSummary chart={step.view.chart} /> : null}
        {record ? (
          <Link className="primary choice" to="/mi-registro" state={record}>
            Ver el registro
          </Link>
        ) : (
          <p>Si necesita el código o cambiar el día, pida ayuda en el hospital.</p>
        )}
      </PatientLayout>
    );
  }

  if (step.kind === "returning") {
    return (
      <PatientLayout
        wide
        step="Paso 2 de 3"
        title="Elija un día nuevo"
        next="Después verá su código. Tome una foto antes de salir."
      >
        <ErrorSummary messages={summary} />
        {step.view.given_names ? (
          <h2>
            {fullName({
              given_names: step.view.given_names,
              first_surname: step.view.first_surname ?? "",
              second_surname: step.view.second_surname,
            })}
          </h2>
        ) : null}
        {step.view.chart && !step.byName ? (
          <>
            <p className="muted">{COPY.returnChartHint}</p>
            <IntakeSummary chart={step.view.chart} />
          </>
        ) : null}
        <form className="stack" onSubmit={(event) => void onBookReturn(event)} noValidate>
          <DayPicker days={days} value={chosen} onChange={setChosen} error={fieldErrors.service_date} />
          <div className="form-actions">
            <button className="primary" type="submit" disabled={pending}>
              {pending ? "Guardando…" : "Elegir este día"}
            </button>
          </div>
        </form>
      </PatientLayout>
    );
  }

  return (
    <PatientLayout
      wide
      step="Paso 2 de 3"
      title="Cree su registro"
      next="Después verá su código. Tome una foto antes de salir."
    >
      {!isConfigured ? <Notice>El registro todavía no está conectado.</Notice> : null}
      <ErrorSummary messages={summary} />
      <form className="stack" onSubmit={(event) => void onSubmitForm(event)} onInput={clearFieldErrors} noValidate>
        <PersonalFields
          errors={fieldErrors}
          cedulaMode={step.noCedula ? "hidden" : "locked"}
          defaults={{
            given_names: "",
            first_surname: "",
            second_surname: "",
            identifier_value: step.identifier_value,
            identifier_complement: step.identifier_complement,
            birth_date: "",
            gender: "",
            has_disability: null,
            disability_detail: "",
            address: "",
            occupation: "",
            has_glasses: null,
            phone_primary: "",
            phone_secondary: "",
            has_allergies: null,
            allergy_detail: "",
          }}
        >
          <DayPicker
            days={days}
            value={chosen}
            onChange={setChosen}
            error={fieldErrors.service_date}
            optional
            legend="Día de visita (opcional)"
          />
        </PersonalFields>
        <MedicalFields errors={fieldErrors} />
        <div className="form-actions">
          <button className="primary" type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Guardar registro"}
          </button>
        </div>
      </form>
    </PatientLayout>
  );
}
