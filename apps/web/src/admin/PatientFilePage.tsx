import { actionLabel, COPY } from "@mmi/shared";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { db, type OutboxItem, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { cedulaLabel, fullName } from "../lib/format";
import { callRpc } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
import { PrintSheet } from "../ui/PrintSheet";
import { AdminShell } from "./AdminShell";

type Activity = {
  action: string;
  actor_type: string;
  server_timestamp: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

export function PatientFilePage() {
  return (
    <AdminShell>
      <File />
    </AdminShell>
  );
}

function File() {
  const { id } = useParams();
  const [patient, setPatient] = useState<PatientRecord | null>(null);
  const [registration, setRegistration] = useState<RegistrationRecord | null>(null);
  const [day, setDay] = useState<ServiceDay | null>(null);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [queued, setQueued] = useState<OutboxItem[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const found = await db.patients.get(id);
        setPatient(found ?? null);
        if (!found) return;
        const current = await db.registrations
          .where("patient_id")
          .equals(found.id)
          .filter((row) => row.status === "active")
          .first();
        setRegistration(current ?? null);
        if (current) setDay((await db.days.get(current.service_day_id)) ?? null);
        const localQueue = await db.outbox.toArray();
        setQueued(
          localQueue.filter((item) => {
            const args = item.args;
            return (
              args.patient_id === found.id ||
              args.registration_id === current?.id ||
              (typeof args.identifier_value === "string" && args.identifier_value === found.identifier_value)
            );
          }),
        );
        if (!found.local && navigator.onLine) {
          await submitMutation("record_patient_view", { patient_id: found.id, ...(await deviceFields()) }).catch(() => undefined);
          const rows = await callRpc<Activity[]>("patient_activity", { patient_id: found.id }).catch(() => null);
          setActivity(rows);
        }
      } finally {
        setLoaded(true);
      }
    })();
  }, [id]);

  if (!loaded) return <p>Cargando…</p>;
  if (!patient || !registration) return <p>No está en la copia de este dispositivo.</p>;

  const provisional = registration.ticket_number == null;
  const variant = code ? "registration" : provisional ? "provisional" : "arrival";

  return (
    <div className="stack">
      <PrintSheet
        variant={variant}
        patientName={fullName(patient)}
        cedula={cedulaLabel(patient.identifier_value, patient.identifier_complement)}
        serviceDate={day?.service_date ?? ""}
        ticketNumber={registration.ticket_number}
        secretCode={code}
        actions={
          <>
            <button className="primary" type="button" onClick={() => window.print()}>
              Imprimir hoja
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => {
                if (!registration || registration.local) return;
                void (async () => {
                  await submitMutation("cancel_registration", {
                    registration_id: registration.id,
                    version: registration.version,
                    ...(await deviceFields()),
                  });
                })();
              }}
            >
              Cancelar registro
            </button>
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
          </>
        }
      />
      <section className="desk-card stack no-print">
        <h2>Actividad</h2>
        {activity == null ? <p>{COPY.historyNeedsInternet}</p> : null}
        <ul>
          {(activity ?? []).map((row) => (
            <li key={`${row.action}-${row.server_timestamp}`}>
              {row.action} · {row.actor_type}
            </li>
          ))}
          {activity == null
            ? queued
                .filter((item) => item.status !== "synced")
                .map((item) => (
                  <li key={item.idempotencyKey}>
                    {actionLabel(item.rpcName)} · {item.status}
                  </li>
                ))
            : null}
        </ul>
      </section>
    </div>
  );
}
