import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { fullName, identityLabel } from "../lib/format";
import { deviceFields, submitMutation } from "../lib/sync";
import { IntakeSummary } from "../ui/intake";
import { PrintSheet } from "../ui/PrintSheet";
import { StaffCodeShare } from "../ui/StaffCodeShare";
import { AdminShell, RequireKey, useStaff } from "./AdminShell";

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
  const [patient, setPatient] = useState<PatientRecord | null>(null);
  const [registration, setRegistration] = useState<RegistrationRecord | null>(null);
  const [day, setDay] = useState<ServiceDay | null>(null);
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
      } finally {
        setLoaded(true);
      }
    })();
  }, [id]);

  if (!loaded) return <p>Cargando…</p>;
  if (!patient || !registration) return <p>No está en la copia de este dispositivo.</p>;

  const provisional = registration.ticket_number == null;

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
        serviceDate={day?.service_date ?? ""}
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
              <>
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
            ) : null}
          </>
        }
      />
    </div>
  );
}
