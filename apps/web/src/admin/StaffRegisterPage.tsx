import { COPY, snapshotMiss, todayInLaPaz } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { formatCivilDate, formatSnapshotTime, fullName, identityLabel } from "../lib/format";
import { callRpc, RpcError } from "../lib/rpc";
import { matchesStaffSearch, parseCedulaQuery } from "../lib/search";
import { deviceFields, submitMutation } from "../lib/sync";
import { DayPicker, type OpenDay } from "../ui/DayPicker";
import { Field } from "../ui/Field";
import {
  fromStoredChart,
  MedicalFields,
  personalErrors,
  PersonalFields,
  readPersonal,
  readVisit,
  toRegistrationArgs,
  visitErrors,
  type PersonalErrors,
  type PersonalValues,
  type VisitErrors,
  type VisitValues,
} from "../ui/intake";
import { ErrorSummary, Notice } from "../ui/Notice";
import { paginate, TablePager } from "../ui/TablePager";
import type { IdentifyResult } from "../patient/registration";
import { AdminShell, RequireKey, useDeskData } from "./AdminShell";

type FieldErrors = PersonalErrors & VisitErrors & { service_date?: string; birth_date?: string };

type DirectoryRow = {
  id: string;
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  identifier_type?: string;
  identifier_value: string;
  identifier_complement: string;
  birth_date?: string | null;
  service_date?: string | null;
};

type Step =
  | { kind: "identify" }
  | { kind: "prior" }
  | {
      kind: "form";
      noCedula: boolean;
      firstTime?: boolean;
      identifier_value: string;
      identifier_complement: string;
      returning?: IdentifyResult;
    }
  | { kind: "upcoming"; view: IdentifyResult };

export function StaffRegisterPage() {
  return (
    <AdminShell>
      <RequireKey permission="patients.register">
        <Form />
      </RequireKey>
    </AdminShell>
  );
}

function Form() {
  const desk = useDeskData();
  const [days, setDays] = useState<OpenDay[]>([]);
  const [downloadedAt, setDownloadedAt] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "prior" });
  const [withoutCedula, setWithoutCedula] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [chosen, setChosen] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState<DirectoryRow[]>([]);

  useEffect(() => {
    void Promise.all([db.days.toArray(), db.registrations.toArray(), db.meta.get("snapshot")]).then(
      ([allDays, registrations, meta]) => {
        setDownloadedAt(meta?.downloadedAt ?? null);
        setDays(openDaysFromDesk(allDays, registrations));
      },
    );
  }, [desk]);

  useEffect(() => {
    if (step.kind !== "identify") return;
    void loadDirectory();
  }, [step.kind, desk]);

  function resetErrors() {
    setError(null);
    setFieldErrors({});
  }

  function clearLookup() {
    setQuery("");
    setPage(1);
  }

  function goPrior() {
    resetErrors();
    setChosen("");
    setWithoutCedula(false);
    clearLookup();
    setStep({ kind: "prior" });
  }

  function goIdentify() {
    resetErrors();
    setChosen("");
    setMessage(null);
    setStep({ kind: "identify" });
  }

  async function loadDirectory() {
    const [people, registrations, allDays] = await Promise.all([
      db.patients.toArray(),
      db.registrations.toArray(),
      db.days.toArray(),
    ]);
    let rows = directoryFromSnapshot(people, registrations, allDays);
    if (navigator.onLine) {
      try {
        const listed = await callRpc<DirectoryRow[]>("list_patients", {});
        if (Array.isArray(listed)) rows = listed;
      } catch {
        /* Keep the snapshot table. */
      }
    }
    setDirectory(rows);
    return rows;
  }

  function applyIdentify(found: IdentifyResult, noCedula: boolean) {
    const parsed = parseCedulaQuery(query);
    if (found.status === "upcoming") {
      setStep({ kind: "upcoming", view: found });
      return;
    }
    setStep({
      kind: "form",
      noCedula,
      identifier_value: found.identifier_value ?? parsed?.identifier_value ?? "",
      identifier_complement: found.identifier_complement ?? parsed?.identifier_complement ?? "",
      returning: found.status === "returning" ? found : undefined,
    });
  }

  async function openDirectoryRow(row: DirectoryRow) {
    resetErrors();
    setPending(true);
    try {
      const fromCopy = await identifyIdInSnapshot(row.id);
      if (fromCopy) {
        applyIdentify(fromCopy, !row.identifier_value || row.identifier_type === "none");
        return;
      }
      if (!navigator.onLine) {
        setError(snapshotMiss(when));
        return;
      }
      if (row.identifier_value) {
        const found = await callRpc<IdentifyResult>("identify_patient", {
          identifier_value: row.identifier_value,
          identifier_complement: row.identifier_complement,
        });
        if (found.status === "unknown") {
          setError(COPY.staffPatientMiss);
          return;
        }
        applyIdentify(found, false);
        return;
      }
      if (!row.birth_date) {
        setError(COPY.staffPatientMiss);
        return;
      }
      const found = await callRpc<IdentifyResult>("identify_patient_by_name", {
        given_names: row.given_names,
        first_surname: row.first_surname,
        second_surname: row.second_surname ?? "",
        birth_date: row.birth_date,
      });
      applyIdentify(
        {
          ...found,
          given_names: found.given_names ?? row.given_names,
          first_surname: found.first_surname ?? row.first_surname,
          second_surname: found.second_surname ?? row.second_surname,
          identifier_value: found.identifier_value ?? "",
          identifier_complement: found.identifier_complement ?? "",
        },
        true,
      );
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : COPY.staffPatientMiss);
    } finally {
      setPending(false);
    }
  }

  async function onSubmitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step.kind !== "form") return;
    const data = new FormData(event.currentTarget);
    const personal = readPersonal(data);
    const visit = readVisit(data);
    const hideCedula = step.noCedula || (Boolean(step.firstTime) && withoutCedula);
    const nextErrors: FieldErrors = {
      ...personalErrors(personal, { requireCedula: !hideCedula }),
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
      const result = await submitMutation("register_patient", {
        ...args,
        identifier_value: hideCedula ? "" : args.identifier_value,
        identifier_complement: hideCedula ? "" : args.identifier_complement,
        service_date: chosen || null,
        ...(await deviceFields()),
      });
      setMessage(
        result && typeof result === "object" && "secret_code" in result && result.secret_code
          ? "Registro listo. Imprímalo antes de salir de esta pantalla."
          : navigator.onLine
            ? "El registro se guardó."
            : "El registro quedó en este dispositivo. El código llegará cuando haya internet.",
      );
      setQuery("");
      setChosen("");
      setWithoutCedula(false);
      setFieldErrors({});
      setStep({ kind: "prior" });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo registrar.");
    } finally {
      setPending(false);
    }
  }

  const summary = [...Object.values(fieldErrors).filter(Boolean), error].filter((item): item is string => Boolean(item));
  const when = downloadedAt ? formatSnapshotTime(downloadedAt) : "esta sesión";
  const visibleDirectory = directory.filter((row) => matchesStaffSearch(row, query));
  const pagedDirectory = paginate(visibleDirectory, page);
  const lookupMiss =
    query.trim() && visibleDirectory.length === 0
      ? navigator.onLine
        ? COPY.staffPatientMiss
        : snapshotMiss(when)
      : null;

  if (step.kind === "prior") {
    return (
      <section className="stack">
        <h1>Registrar paciente</h1>
        <ErrorSummary messages={summary} />
        {message ? <Notice tone="info">{message}</Notice> : null}
        <div className="desk-card stack">
          <fieldset>
            <legend>{COPY.staffCameBefore}</legend>
            <div className="stack">
              <button
                className="primary"
                type="button"
                onClick={() => {
                  resetErrors();
                  setMessage(null);
                  setStep({ kind: "identify" });
                }}
              >
                {COPY.staffCameBeforeYes}
              </button>
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  resetErrors();
                  setMessage(null);
                  setWithoutCedula(false);
                  setStep({
                    kind: "form",
                    noCedula: false,
                    firstTime: true,
                    identifier_value: "",
                    identifier_complement: "",
                  });
                }}
              >
                {COPY.staffCameBeforeNo}
              </button>
            </div>
          </fieldset>
        </div>
      </section>
    );
  }

  if (step.kind === "identify") {
    return (
      <section className="stack">
        <h1>Registrar paciente</h1>
        <ErrorSummary messages={summary} />
        <form
          className="search-bar"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
          }}
          noValidate
        >
          <Field label="Cédula o nombre" error={fieldErrors.identifier_value}>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              autoFocus
              autoComplete="off"
              aria-invalid={fieldErrors.identifier_value ? true : undefined}
            />
          </Field>
          <button className="secondary" type="button" onClick={goPrior}>
            Volver
          </button>
        </form>
        <p className="muted">{COPY.staffRegisterHint}</p>
        {lookupMiss ? <Notice>{lookupMiss}</Notice> : null}
        <div className="desk-card stack">
          <h2>{COPY.staffPatientList}</h2>
          {visibleDirectory.length === 0 && !lookupMiss ? (
            <p className="muted">No hay pacientes para mostrar.</p>
          ) : null}
          {visibleDirectory.length > 0 ? (
            <>
            <div className="desk-table-wrap">
              <table className="desk-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Cédula</th>
                    <th>Día</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedDirectory.items.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Nombre">{fullName(row)}</td>
                      <td data-label="Cédula">
                        {identityLabel(row.identifier_value, row.identifier_complement, row.identifier_type)}
                      </td>
                      <td data-label="Día">{row.service_date ? formatCivilDate(row.service_date) : "Sin cupo actual"}</td>
                      <td data-label="Acción">
                        <button
                          className="secondary"
                          type="button"
                          disabled={pending}
                          onClick={() => void openDirectoryRow(row)}
                        >
                          Elegir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePager
              page={pagedDirectory.page}
              pageCount={pagedDirectory.pageCount}
              total={pagedDirectory.total}
              onPage={setPage}
            />
            </>
          ) : null}
        </div>
      </section>
    );
  }

  if (step.kind === "upcoming") {
    return (
      <section className="stack">
        <h1>Registrar paciente</h1>
        <Notice tone="info">{COPY.alreadyHasCupo}</Notice>
        {step.view.given_names ? (
          <h2>
            {fullName({
              given_names: step.view.given_names,
              first_surname: step.view.first_surname ?? "",
              second_surname: step.view.second_surname,
            })}
          </h2>
        ) : null}
        {step.view.service_date ? <p>Día: {formatCivilDate(step.view.service_date)}</p> : null}
        {step.view.next_service_date ? (
          <p>
            {COPY.nextVisit}: {formatCivilDate(step.view.next_service_date)}
          </p>
        ) : null}
        {step.view.patient_id ? (
          <Link className="primary choice" to={`/admin/paciente/${step.view.patient_id}`}>
            Abrir el expediente
          </Link>
        ) : null}
        <button className="secondary" type="button" onClick={goIdentify}>
          Volver
        </button>
      </section>
    );
  }

  const returningDefaults = step.returning?.chart
    ? fromStoredChart(
        {
          given_names: step.returning.given_names ?? "",
          first_surname: step.returning.first_surname ?? "",
          second_surname: step.returning.second_surname ?? "",
          identifier_value: step.identifier_value,
          identifier_complement: step.identifier_complement,
        },
        step.returning.chart,
      )
    : null;
  const formDefaults: PersonalValues | undefined = returningDefaults?.personal ?? {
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
  };
  const visitDefaults: VisitValues | undefined = returningDefaults?.visit;
  const hideCedula = step.noCedula || (Boolean(step.firstTime) && withoutCedula);
  const cedulaMode = hideCedula ? "hidden" : step.firstTime ? "edit" : "locked";

  return (
    <section className="stack">
      <h1>Registrar paciente</h1>
      <p className="muted">
        La ficha de pre-registro termina en “¿Ha tenido?”. El examen y el informe quirúrgico los completa el médico en el
        hospital.
      </p>
      <ErrorSummary messages={summary} />
      {step.returning ? <Notice tone="info">{COPY.returnChartHint}</Notice> : null}
      <form
        key={`${step.identifier_value}-${step.noCedula}-${step.firstTime ? "first" : "known"}-${step.returning?.patient_id ?? "new"}`}
        className="desk-card stack"
        onSubmit={(event) => void onSubmitForm(event)}
        onInput={() => setFieldErrors((current) => (Object.values(current).some(Boolean) ? {} : current))}
        noValidate
      >
        {step.firstTime ? (
          <label className="choice-row">
            <input
              type="checkbox"
              checked={withoutCedula}
              onChange={(event) => setWithoutCedula(event.target.checked)}
            />
            {COPY.staffNoCedula}
          </label>
        ) : null}
        <PersonalFields errors={fieldErrors} cedulaMode={cedulaMode} defaults={formDefaults}>
          <DayPicker
            days={days}
            value={chosen}
            onChange={setChosen}
            error={fieldErrors.service_date}
            allowOverCapacity
            optional
            legend="Día de visita (opcional)"
          />
        </PersonalFields>
        <MedicalFields errors={fieldErrors} personal={formDefaults} visit={visitDefaults} />
        <div className="row">
          <button className="primary" type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Guardar registro"}
          </button>
          <button className="secondary" type="button" onClick={step.firstTime ? goPrior : goIdentify}>
            Volver
          </button>
        </div>
      </form>
    </section>
  );
}

function openDaysFromDesk(days: ServiceDay[], registrations: RegistrationRecord[]): OpenDay[] {
  return days
    .filter((day) => day.status === "open")
    .map((day) => ({
      service_date: day.service_date,
      remaining: Math.max(
        day.capacity - registrations.filter((row) => row.service_day_id === day.id && row.status === "active").length,
        0,
      ),
    }))
    .sort((a, b) => a.service_date.localeCompare(b.service_date));
}

function resultFromPatient(
  patient: PatientRecord,
  registrations: RegistrationRecord[],
  days: ServiceDay[],
): IdentifyResult {
  const today = todayInLaPaz();
  const upcoming = registrations
    .filter((row) => row.patient_id === patient.id && row.status === "active")
    .map((registration) => ({
      registration,
      day: days.find((day) => day.id === registration.service_day_id),
    }))
    .filter((item): item is { registration: RegistrationRecord; day: ServiceDay } =>
      Boolean(item.day && item.day.service_date >= today),
    )
    .sort((a, b) => a.day.service_date.localeCompare(b.day.service_date));
  const current = upcoming[0];
  const later = upcoming[1];
  return {
    status: current ? "upcoming" : "returning",
    patient_id: patient.id,
    given_names: patient.given_names,
    first_surname: patient.first_surname,
    second_surname: patient.second_surname,
    identifier_value: patient.identifier_type === "none" ? "" : patient.identifier_value,
    identifier_complement: patient.identifier_complement,
    service_date: current?.day.service_date,
    registration_id: current?.registration.id,
    version: current?.registration.version,
    next_service_date: later?.day.service_date ?? null,
    next_registration_id: later?.registration.id ?? null,
    next_version: later?.registration.version ?? null,
    visit_reason: current?.registration.visit_reason ?? null,
    next_visit_reason: later?.registration.visit_reason ?? null,
    birth_date: patient.chart?.birth_date,
    chart: patient.chart ?? undefined,
  };
}

async function identifyIdInSnapshot(id: string): Promise<IdentifyResult | null> {
  const [patients, registrations, days] = await Promise.all([
    db.patients.toArray(),
    db.registrations.toArray(),
    db.days.toArray(),
  ]);
  const patient = patients.find((row) => row.id === id);
  if (!patient) return null;
  return resultFromPatient(patient, registrations, days);
}

function directoryFromSnapshot(
  patients: PatientRecord[],
  registrations: RegistrationRecord[],
  days: ServiceDay[],
): DirectoryRow[] {
  return patients
    .map((patient) => {
      const result = resultFromPatient(patient, registrations, days);
      return {
        id: patient.id,
        given_names: patient.given_names,
        first_surname: patient.first_surname,
        second_surname: patient.second_surname,
        identifier_type: patient.identifier_type,
        identifier_value: patient.identifier_type === "none" ? "" : patient.identifier_value,
        identifier_complement: patient.identifier_complement,
        birth_date: patient.chart?.birth_date ?? null,
        service_date: result.service_date ?? null,
      };
    })
    .sort((a, b) => fullName(a).localeCompare(fullName(b), "es"));
}
