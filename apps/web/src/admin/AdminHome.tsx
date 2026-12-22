import { COPY, formatListCode, snapshotMiss, todayInLaPaz } from "@mmi/shared";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { formatCivilDate, formatSnapshotTime, fullName, identityLabel } from "../lib/format";
import { callRpc } from "../lib/rpc";
import { matchesStaffSearch } from "../lib/search";
import { refreshSnapshot } from "../lib/sync";
import { Field } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { paginate, TablePager } from "../ui/TablePager";
import { AdminShell, RequireKey, useDeskData } from "./AdminShell";

type DirectoryRow = {
  id: string;
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  identifier_type?: string;
  identifier_value: string;
  identifier_complement: string;
  service_date?: string | null;
};

type Hit = {
  key: string;
  patient: DirectoryRow;
  registration?: RegistrationRecord;
  day?: ServiceDay;
};

export function AdminHome() {
  return (
    <AdminShell>
      <RequireKey permission="patients.search">
        <Search />
      </RequireKey>
    </AdminShell>
  );
}

function Search() {
  const desk = useDeskData();
  const [rows, setRows] = useState<Hit[]>([]);
  const [downloadedAt, setDownloadedAt] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const refreshedMissing = useRef("");

  useEffect(() => {
    void loadRows();
  }, [desk]);

  async function loadRows() {
    let [patients, registrations, days, meta] = await Promise.all([
      db.patients.toArray(),
      db.registrations.toArray(),
      db.days.toArray(),
      db.meta.get("snapshot"),
    ]);
    let people = directoryFromSnapshot(patients, registrations, days);
    if (navigator.onLine) {
      try {
        const listed = await callRpc<DirectoryRow[]>("list_patients", {});
        if (Array.isArray(listed)) {
          const localIds = new Set(patients.map((row) => row.id));
          const missingKey = listed
            .filter((row) => !localIds.has(row.id))
            .map((row) => row.id)
            .sort()
            .join(",");
          if (missingKey && refreshedMissing.current !== missingKey) {
            refreshedMissing.current = missingKey;
            try {
              await refreshSnapshot();
              window.dispatchEvent(new Event("mmi-desk"));
              [patients, registrations, days, meta] = await Promise.all([
                db.patients.toArray(),
                db.registrations.toArray(),
                db.days.toArray(),
                db.meta.get("snapshot"),
              ]);
              people = directoryFromSnapshot(patients, registrations, days);
            } catch {
              /* Keep the online directory even if the copy stays stale. */
            }
          }
          const seen = new Set(listed.map((row) => row.id));
          people = [...listed, ...people.filter((row) => !seen.has(row.id))];
        }
      } catch {
        /* Keep the snapshot table. */
      }
    }
    setRows(searchHits(people, registrations, days));
    setDownloadedAt(meta?.downloadedAt ?? null);
  }

  const visible = rows.filter((hit) =>
    matchesStaffSearch(
      {
        ...hit.patient,
        list_code: formatListCode(hit.registration?.list_letter, hit.registration?.list_number),
      },
      query,
    ),
  );
  const paged = paginate(visible, page);
  const when = downloadedAt ? formatSnapshotTime(downloadedAt) : "esta sesión";
  const miss =
    query.trim() && visible.length === 0
      ? navigator.onLine
        ? COPY.staffPatientMiss
        : snapshotMiss(when)
      : null;

  return (
    <section className="stack">
      <h1>Buscar paciente</h1>
      <form
        className="search-bar"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Field label="Cédula o nombre">
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            autoComplete="off"
          />
        </Field>
      </form>
      <p className="muted">{COPY.staffRegisterHint}</p>
      {miss ? <Notice>{miss}</Notice> : null}
      <div className="desk-card stack">
        <h2>{COPY.staffPatientList}</h2>
        {visible.length === 0 && !miss ? <p className="muted">No hay pacientes para mostrar.</p> : null}
        {visible.length > 0 ? (
          <>
            <div className="desk-table-wrap">
              <table className="desk-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Cédula</th>
                    <th>{COPY.listCode}</th>
                    <th>Día</th>
                    <th>Estado</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map((hit) => (
                    <tr key={hit.key}>
                      <td data-label="Nombre">{fullName(hit.patient)}</td>
                      <td data-label="Cédula">
                        {identityLabel(
                          hit.patient.identifier_value,
                          hit.patient.identifier_complement,
                          hit.patient.identifier_type,
                        )}
                      </td>
                      <td data-label={COPY.listCode}>
                        {formatListCode(hit.registration?.list_letter, hit.registration?.list_number) || "—"}
                      </td>
                      <td data-label="Día">{dayLabel(hit)}</td>
                      <td data-label="Estado">
                        <span className="table-status">
                          {hit.registration?.ticket_number == null && hit.registration ? (
                            <span className="chip chip-warn">provisional</span>
                          ) : null}
                          {hit.registration?.visit_reason?.trim() ? (
                            <span>
                              {COPY.visitReason}: {hit.registration.visit_reason.trim()}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td data-label="Acción">
                        <Link className="secondary" to={`/admin/paciente/${hit.patient.id}`}>
                          Abrir
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePager
              page={paged.page}
              pageCount={paged.pageCount}
              total={paged.total}
              onPage={setPage}
            />
          </>
        ) : null}
      </div>
    </section>
  );
}

function directoryFromSnapshot(
  patients: PatientRecord[],
  registrations: RegistrationRecord[],
  days: ServiceDay[],
): DirectoryRow[] {
  return patients
    .map((patient) => {
      const upcoming = upcomingPending(patient.id, registrations, days);
      return {
        id: patient.id,
        given_names: patient.given_names,
        first_surname: patient.first_surname,
        second_surname: patient.second_surname,
        identifier_type: patient.identifier_type,
        identifier_value: patient.identifier_type === "none" ? "" : patient.identifier_value,
        identifier_complement: patient.identifier_complement,
        service_date: upcoming?.day.service_date ?? null,
      };
    })
    .sort((a, b) => fullName(a).localeCompare(fullName(b), "es"));
}

function upcomingPending(
  patientId: string,
  registrations: RegistrationRecord[],
  days: ServiceDay[],
) {
  const today = todayInLaPaz();
  return registrations
    .filter((row) => row.patient_id === patientId && row.status === "active" && !row.attended_at)
    .map((registration) => ({
      registration,
      day: days.find((item) => item.id === registration.service_day_id),
    }))
    .filter((visit): visit is { registration: RegistrationRecord; day: ServiceDay } =>
      Boolean(visit.day && visit.day.service_date >= today),
    )
    .sort((a, b) => a.day.service_date.localeCompare(b.day.service_date))[0];
}

function searchHits(people: DirectoryRow[], registrations: RegistrationRecord[], days: ServiceDay[]): Hit[] {
  const today = todayInLaPaz();
  return people.map((patient) => {
    const pending = upcomingPending(patient.id, registrations, days);
    if (pending) {
      return {
        key: patient.id,
        patient,
        registration: pending.registration,
        day: pending.day,
      };
    }
    const snapshotKnowsCupos = registrations.some((row) => {
      if (row.patient_id !== patient.id || row.status !== "active") return false;
      const day = days.find((item) => item.id === row.service_day_id);
      return Boolean(day && day.service_date >= today);
    });
    if (snapshotKnowsCupos) {
      return { key: patient.id, patient: { ...patient, service_date: null } };
    }
    return {
      key: patient.id,
      patient,
      day: patient.service_date ? days.find((item) => item.service_date === patient.service_date) : undefined,
    };
  });
}

function dayLabel(hit: Hit) {
  const iso = hit.day?.service_date ?? (hit.registration ? undefined : hit.patient.service_date);
  return iso ? formatCivilDate(iso) : "Sin cupo actual";
}
