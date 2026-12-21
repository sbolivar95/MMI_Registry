import { COPY, placesLeft, todayInLaPaz } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { formatCivilDate, fullName, identityLabel } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
import { ConfirmDangerDialog } from "../ui/Dialog";
import { IntakeSummary } from "../ui/intake";
import { ErrorSummary, Notice } from "../ui/Notice";
import { PrintSheet } from "../ui/PrintSheet";
import { StaffCodeShare } from "../ui/StaffCodeShare";
import { AdminShell, RequireKey, useDeskData, useStaff } from "./AdminShell";

type Visit = { registration: RegistrationRecord; day: ServiceDay };
type OpenDay = { service_date: string; remaining: number };

export function PatientFilePage() {
  return (
    <AdminShell>
      <RequireKey permission="patients.search">
        <File />
      </RequireKey>
    </AdminShell>
  );
}

function File() {
  const { id } = useParams();
  const { can } = useStaff();
  const desk = useDeskData();
  const [patient, setPatient] = useState<PatientRecord | null>(null);
  const [currentVisit, setCurrentVisit] = useState<Visit | null>(null);
  const [followUpVisit, setFollowUpVisit] = useState<Visit | null>(null);
  const [openDays, setOpenDays] = useState<OpenDay[]>([]);
  const [followUpDay, setFollowUpDay] = useState("");
  const [followUpReason, setFollowUpReason] = useState("");
  const [changeDay, setChangeDay] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [followUpDayError, setFollowUpDayError] = useState<string | undefined>();
  const [followUpReasonError, setFollowUpReasonError] = useState<string | undefined>();
  const [changeDayError, setChangeDayError] = useState<string | undefined>();
  const [loaded, setLoaded] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<{ visit: Visit; label: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const found = await db.patients.get(id);
        setPatient(found ?? null);
        if (!found) return;
        const today = todayInLaPaz();
        const [rows, allDays, allRegistrations] = await Promise.all([
          db.registrations.where("patient_id").equals(found.id).toArray(),
          db.days.toArray(),
          db.registrations.toArray(),
        ]);
        const visits = rows
          .filter((row) => row.status === "active")
          .map((registration) => {
            const day = allDays.find((item) => item.id === registration.service_day_id);
            return day ? { registration, day } : null;
          })
          .filter((visit): visit is Visit => Boolean(visit))
          .sort((a, b) => a.day.service_date.localeCompare(b.day.service_date));
        const upcoming = visits.filter((visit) => visit.day.service_date >= today);
        setCurrentVisit(upcoming[0] ?? visits[0] ?? null);
        setFollowUpVisit(upcoming[1] ?? null);
        setOpenDays(
          allDays
            .filter((day) => day.status === "open" && day.service_date >= today)
            .map((day) => ({
              service_date: day.service_date,
              remaining: Math.max(
                day.capacity - allRegistrations.filter((row) => row.service_day_id === day.id && row.status === "active").length,
                0,
              ),
            }))
            .sort((a, b) => a.service_date.localeCompare(b.service_date)),
        );
      } finally {
        setLoaded(true);
      }
    })();
  }, [id, desk]);

  if (!loaded) return <p>Cargando…</p>;
  if (!patient) return <p>No está en la copia de este dispositivo.</p>;

  const current = currentVisit;
  const today = todayInLaPaz();
  const currentIsUpcoming = Boolean(current && current.day.service_date >= today);
  const nextDate = followUpVisit ? followUpVisit.day.service_date : null;
  const visitReason = (followUpVisit?.registration.visit_reason || current?.registration.visit_reason || "").trim();
  const provisional = Boolean(
    current &&
      (current.registration.ticket_number == null ||
        (followUpVisit && followUpVisit.registration.ticket_number == null)),
  );
  const canRegister = can("patients.register");
  const canMarkAttended = Boolean(
    current && currentIsUpcoming && !current.registration.attended_at && canRegister && !current.registration.local,
  );
  const canBookFollowUp = Boolean(current && currentIsUpcoming && !followUpVisit && canRegister);
  const movableVisit = followUpVisit ?? (current && currentIsUpcoming ? current : null);
  const occupiedDate = followUpVisit && current ? current.day.service_date : undefined;
  const canChangeDay = Boolean(movableVisit && canRegister && !movableVisit.registration.local);
  const changeDayOptions = openDays.filter(
    (day) =>
      day.remaining > 0 &&
      day.service_date !== movableVisit?.day.service_date &&
      day.service_date !== occupiedDate,
  );
  const followUpOptions = openDays.filter(
    (day) => current && day.service_date > current.day.service_date && day.remaining > 0,
  );
  const summary = [followUpDayError, followUpReasonError, changeDayError, error].filter((item): item is string =>
    Boolean(item),
  );

  async function cancelVisit(visit: Visit) {
    if (visit.registration.local) return;
    setError(null);
    setMessage(null);
    try {
      await submitMutation("cancel_registration", {
        registration_id: visit.registration.id,
        version: visit.registration.version,
        ...(await deviceFields()),
      });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo cancelar.");
    }
  }

  async function onMarkAttended() {
    if (!currentVisit || currentVisit.registration.local) return;
    setError(null);
    setMessage(null);
    try {
      await submitMutation("mark_attended", {
        registration_id: currentVisit.registration.id,
        version: currentVisit.registration.version,
        ...(await deviceFields()),
      });
      setMessage(COPY.attendedSaved);
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo marcar como atendido.");
    }
  }

  async function onBookFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!patient) return;
    const reason = followUpReason.trim();
    let blocked = false;
    if (!followUpDay) {
      setFollowUpDayError("Elija un día.");
      blocked = true;
    } else {
      setFollowUpDayError(undefined);
    }
    if (!reason) {
      setFollowUpReasonError(COPY.visitReasonRequired);
      blocked = true;
    } else {
      setFollowUpReasonError(undefined);
    }
    if (blocked) {
      setError(null);
      return;
    }
    setError(null);
    setMessage(null);
    try {
      await submitMutation("book_follow_up", {
        patient_id: patient.id,
        service_date: followUpDay,
        visit_reason: reason,
        ...(await deviceFields()),
      });
      setMessage(COPY.followUpSaved);
      setFollowUpDay("");
      setFollowUpReason("");
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar la cita.");
    }
  }

  async function onChangeDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!movableVisit || movableVisit.registration.local) return;
    if (!changeDay) {
      setChangeDayError("Elija un día.");
      setError(null);
      return;
    }
    setChangeDayError(undefined);
    setError(null);
    setMessage(null);
    try {
      await submitMutation("staff_change_registration_day", {
        registration_id: movableVisit.registration.id,
        service_date: changeDay,
        version: movableVisit.registration.version,
        ...(await deviceFields()),
      });
      setMessage(COPY.daySaved);
      setChangeDay("");
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo cambiar el día.");
    }
  }

  function visitLine(visit: Visit) {
    const attended = Boolean(visit.registration.attended_at);
    const reason = visit.registration.visit_reason?.trim();
    return (
      <>
        <p>
          Día: {formatCivilDate(visit.day.service_date)}
          {visit.registration.ticket_number == null ? " · provisional" : ""}
          {attended ? ` · ${COPY.attended}` : ""}
        </p>
        {reason ? (
          <p>
            {COPY.visitReason}: {reason}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <div className="stack">
      {code ? (
        <StaffCodeShare
          code={code}
          phone={patient.chart?.phone_primary}
          onDismiss={() => setCode(null)}
        />
      ) : null}
      <PrintSheet
        variant={provisional ? "provisional" : "arrival"}
        patientName={fullName(patient)}
        cedula={identityLabel(patient.identifier_value, patient.identifier_complement, patient.identifier_type)}
        serviceDate={current?.day.service_date ?? ""}
        nextServiceDate={nextDate}
        visitReason={visitReason || null}
        extra={
          patient.chart ? (
            <IntakeSummary chart={patient.chart} />
          ) : (
            <p>La ficha de pre-registro no está en esta copia.</p>
          )
        }
        actions={
          <>
            {can("patients.print") ? (
              <button className="primary" type="button" onClick={() => window.print()}>
                Imprimir hoja
              </button>
            ) : null}
            {can("patients.register") ? (
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  if (patient.local) return;
                  void (async () => {
                    const result = await submitMutation("reissue_secret_code", {
                      patient_id: patient.id,
                      ...(await deviceFields()),
                    });
                    if (result && typeof result === "object" && "secret_code" in result) {
                      setCode(String(result.secret_code));
                    }
                  })();
                }}
              >
                Nuevo código
              </button>
            ) : null}
          </>
        }
      />
      {canRegister ? (
        <section className="desk-card file-actions no-print">
          <h2>Cupos</h2>
          {current ? visitLine(current) : <p>Sin cupo actual.</p>}
          {followUpVisit ? (
            <>
              <p>
                {COPY.nextVisit}: {formatCivilDate(followUpVisit.day.service_date)}
                {followUpVisit.registration.ticket_number == null ? " · provisional" : ""}
              </p>
              {followUpVisit.registration.visit_reason?.trim() ? (
                <p>
                  {COPY.visitReason}: {followUpVisit.registration.visit_reason.trim()}
                </p>
              ) : null}
            </>
          ) : null}
          <div className="row">
            {canMarkAttended ? (
              <button className="primary" type="button" onClick={() => void onMarkAttended()}>
                {COPY.markAttended}
              </button>
            ) : null}
            {current ? (
              <button
                className="secondary"
                type="button"
                onClick={() =>
                  setPendingCancel({
                    visit: current,
                    label: followUpVisit
                      ? current.day.service_date === today
                        ? "Cancelar el cupo de hoy"
                        : "Cancelar este cupo"
                      : "Cancelar registro",
                  })
                }
              >
                {followUpVisit
                  ? current.day.service_date === today
                    ? "Cancelar el cupo de hoy"
                    : "Cancelar este cupo"
                  : "Cancelar registro"}
              </button>
            ) : null}
            {followUpVisit ? (
              <button
                className="secondary"
                type="button"
                onClick={() => setPendingCancel({ visit: followUpVisit, label: "Cancelar la siguiente cita" })}
              >
                Cancelar la siguiente cita
              </button>
            ) : null}
          </div>
          {canBookFollowUp || canChangeDay ? (
            <>
              <ErrorSummary messages={summary} />
              {message ? <Notice tone="info">{message}</Notice> : null}
            </>
          ) : error ? (
            <ErrorSummary messages={[error]} />
          ) : message ? (
            <Notice tone="info">{message}</Notice>
          ) : null}
          {canBookFollowUp ? (
            <form className="file-action" onSubmit={(event) => void onBookFollowUp(event)} noValidate>
              <h2>{COPY.bookFollowUp}</h2>
              <p className="muted">{COPY.followUpHint}</p>
              <div className="row">
                <label className="field">
                  <span className="field-label">Día de la siguiente visita</span>
                  <select
                    value={followUpDay}
                    onChange={(event) => {
                      setFollowUpDay(event.target.value);
                      setFollowUpDayError(undefined);
                    }}
                    aria-invalid={followUpDayError ? true : undefined}
                  >
                    <option value="" disabled>
                      Elija un día
                    </option>
                    {followUpOptions.map((day) => (
                      <option key={day.service_date} value={day.service_date}>
                        {formatCivilDate(day.service_date)} · {placesLeft(day.remaining)}
                      </option>
                    ))}
                  </select>
                  {followUpDayError ? <span className="field-error">{followUpDayError}</span> : null}
                </label>
                <label className="field field-motivo">
                  <span className="field-label">{COPY.visitReason}</span>
                  <textarea
                    value={followUpReason}
                    onChange={(event) => {
                      setFollowUpReason(event.target.value);
                      setFollowUpReasonError(undefined);
                    }}
                    maxLength={200}
                    rows={1}
                    aria-label={COPY.visitReason}
                    aria-invalid={followUpReasonError ? true : undefined}
                  />
                  <span className="field-hint">{COPY.visitReasonHint}</span>
                  {followUpReasonError ? <span className="field-error">{followUpReasonError}</span> : null}
                </label>
                <button className="primary" type="submit">
                  {COPY.bookFollowUp}
                </button>
              </div>
            </form>
          ) : null}
          {canChangeDay && movableVisit ? (
            <form className="file-action" onSubmit={(event) => void onChangeDay(event)} noValidate>
              <h2>{COPY.changeDay}</h2>
              <p className="muted">Día actual: {formatCivilDate(movableVisit.day.service_date)}</p>
              <div className="row">
                <label className="field">
                  <span className="field-label">Nuevo día</span>
                  <select
                    value={changeDay}
                    onChange={(event) => {
                      setChangeDay(event.target.value);
                      setChangeDayError(undefined);
                    }}
                    aria-invalid={changeDayError ? true : undefined}
                  >
                    <option value="" disabled>
                      Elija un día
                    </option>
                    {changeDayOptions.map((day) => (
                      <option key={day.service_date} value={day.service_date}>
                        {formatCivilDate(day.service_date)} · {placesLeft(day.remaining)}
                      </option>
                    ))}
                  </select>
                  {changeDayError ? <span className="field-error">{changeDayError}</span> : null}
                </label>
                <button className="primary" type="submit">
                  {COPY.changeDay}
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ) : followUpVisit ? (
        <p className="no-print">
          {COPY.nextVisit}: {formatCivilDate(followUpVisit.day.service_date)}
        </p>
      ) : error ? (
        <ErrorSummary messages={[error]} />
      ) : message ? (
        <Notice tone="info">{message}</Notice>
      ) : null}
      {pendingCancel ? (
        <ConfirmDangerDialog
          title={pendingCancel.label}
          body={COPY.cancelCupoBody}
          checkboxLabel={COPY.confirmCancelCupo}
          confirmLabel={pendingCancel.label}
          onClose={() => setPendingCancel(null)}
          onConfirm={() => {
            const visit = pendingCancel.visit;
            setPendingCancel(null);
            void cancelVisit(visit);
          }}
        />
      ) : null}
    </div>
  );
}
