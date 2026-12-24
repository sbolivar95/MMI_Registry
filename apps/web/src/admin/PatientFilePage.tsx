import { COPY, addCivilDays, formatListCode, isRealIsoDate, snapshotMiss, todayInLaPaz } from "@mmi/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { formatCivilDate, formatSnapshotTime, fullName, identityLabel } from "../lib/format";
import { printWithMode } from "../lib/print";
import { RpcError } from "../lib/rpc";
import { deviceFields, refreshSnapshot, submitMutation } from "../lib/sync";
import { DayPicker } from "../ui/DayPicker";
import { ConfirmDangerDialog, Dialog } from "../ui/Dialog";
import { IntakeSummary } from "../ui/intake";
import { ErrorSummary, Notice } from "../ui/Notice";
import { OphthalmicChart } from "../ui/OphthalmicChart";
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
  const [assignDay, setAssignDay] = useState("");
  const [assignDayError, setAssignDayError] = useState<string | undefined>();
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [followUpDayError, setFollowUpDayError] = useState<string | undefined>();
  const [followUpReasonError, setFollowUpReasonError] = useState<string | undefined>();
  const [changeDayError, setChangeDayError] = useState<string | undefined>();
  const [changeDayOpen, setChangeDayOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<{ visit: Visit; label: string } | null>(null);
  const [missWhen, setMissWhen] = useState("esta sesión");
  const refreshedId = useRef<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const meta = await db.meta.get("snapshot");
        setMissWhen(meta?.downloadedAt ? formatSnapshotTime(meta.downloadedAt) : "esta sesión");
        let found = await db.patients.get(id);
        if (!found && navigator.onLine && refreshedId.current !== id) {
          refreshedId.current = id;
          try {
            await refreshSnapshot();
            window.dispatchEvent(new Event("mmi-desk"));
            found = await db.patients.get(id);
          } catch {
            /* Keep the miss if the copy cannot be refreshed. */
          }
        }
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
  if (!patient) return <p>{snapshotMiss(missWhen)}</p>;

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
  const movableVisit = current && currentIsUpcoming ? current : null;
  const canChangeDay = Boolean(
    movableVisit && canRegister && !movableVisit.registration.local && !movableVisit.registration.attended_at,
  );
  const canCancelCurrent = Boolean(
    current && canRegister && !current.registration.local && !current.registration.attended_at,
  );
  const canCancelFollowUp = Boolean(
    followUpVisit && canRegister && !followUpVisit.registration.local && !followUpVisit.registration.attended_at,
  );
  const canAssignDay = Boolean(canRegister && !currentIsUpcoming && !followUpVisit);
  const minFollowUpDate = current
    ? addCivilDays(current.day.service_date > today ? current.day.service_date : today, 1)
    : addCivilDays(today, 1);
  const summary = [followUpDayError, followUpReasonError, assignDayError, changeDayOpen ? null : error].filter(
    (item): item is string => Boolean(item),
  );

  function closeChangeDay() {
    setChangeDayOpen(false);
    setChangeDay("");
    setChangeDayError(undefined);
  }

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
    } else if (!isRealIsoDate(followUpDay) || followUpDay <= today) {
      setFollowUpDayError(COPY.followUpPast);
      blocked = true;
    } else if (current && followUpDay <= current.day.service_date) {
      setFollowUpDayError(COPY.followUpAfter);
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

  async function onAssignDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!patient) return;
    if (!assignDay) {
      setAssignDayError("Elija un día.");
      setError(null);
      return;
    }
    setAssignDayError(undefined);
    setError(null);
    setMessage(null);
    try {
      await submitMutation("assign_visit_day", {
        patient_id: patient.id,
        service_date: assignDay,
        ...(await deviceFields()),
      });
      setMessage(COPY.assignDaySaved);
      setAssignDay("");
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el día.");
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
      closeChangeDay();
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo cambiar el día.");
    }
  }

  function visitLine(visit: Visit) {
    const attended = Boolean(visit.registration.attended_at);
    const reason = visit.registration.visit_reason?.trim();
    const listCode = formatListCode(visit.registration.list_letter, visit.registration.list_number);
    return (
      <>
        <p>
          Día: {formatCivilDate(visit.day.service_date)}
          {listCode ? ` · ${listCode}` : ""}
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
        listCode={formatListCode(current?.registration.list_letter, current?.registration.list_number)}
        hideVisitOnScreen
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
              <button className="primary" type="button" onClick={() => printWithMode("hoja")}>
                Imprimir hoja
              </button>
            ) : null}
            {can("patients.print") && patient.chart ? (
              <button className="secondary" type="button" onClick={() => printWithMode("ficha")}>
                Imprimir ficha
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
      {patient.chart ? (
        <OphthalmicChart
          patientName={fullName(patient)}
          cedula={identityLabel(patient.identifier_value, patient.identifier_complement, patient.identifier_type)}
          serviceDate={current?.day.service_date ?? ""}
          chart={patient.chart}
          provisional={provisional}
        />
      ) : null}
      <article className="sheet visit-sheet file-actions no-print">
        <h2>{COPY.visitSheet}</h2>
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
        {canAssignDay || canBookFollowUp || canChangeDay || canCancelCurrent || canCancelFollowUp ? (
          <>
            <ErrorSummary messages={summary} />
            {message ? <Notice tone="info">{message}</Notice> : null}
          </>
        ) : error ? (
          <ErrorSummary messages={[error]} />
        ) : message ? (
          <Notice tone="info">{message}</Notice>
        ) : null}
        {canRegister ? (
          <>
            <div className="row">
              {canMarkAttended ? (
                <button className="primary" type="button" onClick={() => void onMarkAttended()}>
                  {COPY.markAttended}
                </button>
              ) : null}
              {canChangeDay ? (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    setChangeDay("");
                    setChangeDayError(undefined);
                    setError(null);
                    setChangeDayOpen(true);
                  }}
                >
                  {COPY.changeDay}
                </button>
              ) : null}
              {canCancelCurrent && current ? (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setPendingCancel({ visit: current, label: COPY.cancelCupo })}
                >
                  {COPY.cancelCupo}
                </button>
              ) : null}
              {canCancelFollowUp && followUpVisit ? (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setPendingCancel({ visit: followUpVisit, label: "Cancelar la siguiente cita" })}
                >
                  Cancelar la siguiente cita
                </button>
              ) : null}
            </div>
            {canAssignDay ? (
              <form className="file-action" onSubmit={(event) => void onAssignDay(event)} noValidate>
                <h2>{COPY.assignDay}</h2>
                <p className="muted">{COPY.assignDayHint}</p>
                <DayPicker
                  days={openDays}
                  value={assignDay}
                  onChange={(date) => {
                    setAssignDay(date);
                    setAssignDayError(undefined);
                  }}
                  error={assignDayError}
                  name="assign_day"
                  legend="Día de la visita"
                  allowOverCapacity
                />
                <button className="primary" type="submit">
                  {COPY.assignDay}
                </button>
              </form>
            ) : null}
            {canBookFollowUp ? (
              <form className="file-action" onSubmit={(event) => void onBookFollowUp(event)} noValidate>
                <h2>{COPY.bookFollowUp}</h2>
                <p className="muted">{COPY.followUpHint}</p>
                <div className="row">
                  <label className="field">
                    <span className="field-label">Día de la siguiente visita</span>
                    <input
                      type="date"
                      value={followUpDay}
                      min={minFollowUpDate}
                      onChange={(event) => {
                        setFollowUpDay(event.target.value);
                        setFollowUpDayError(undefined);
                      }}
                      aria-invalid={followUpDayError ? true : undefined}
                    />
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
          </>
        ) : null}
      </article>
      {changeDayOpen && movableVisit ? (
        <Dialog title={COPY.changeDay} onClose={closeChangeDay}>
          <form className="stack" onSubmit={(event) => void onChangeDay(event)} noValidate>
            <p className="muted">Día actual: {formatCivilDate(movableVisit.day.service_date)}</p>
            {error ? <Notice>{error}</Notice> : null}
            <DayPicker
              days={openDays}
              value={changeDay}
              onChange={(date) => {
                setChangeDay(date);
                setChangeDayError(undefined);
              }}
              exclude={[movableVisit.day.service_date, followUpVisit?.day.service_date].filter(
                (date): date is string => Boolean(date),
              )}
              error={changeDayError}
              name="change_day"
              legend="Nuevo día"
              allowOverCapacity
              inline
            />
            <div className="dialog-actions">
              <button className="secondary" type="button" onClick={closeChangeDay}>
                Volver
              </button>
              <button className="primary" type="submit">
                {COPY.changeDay}
              </button>
            </div>
          </form>
        </Dialog>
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
