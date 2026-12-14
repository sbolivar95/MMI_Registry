import { snapshotMiss } from "@mmi/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type ServiceDay } from "../lib/db";
import { cedulaLabel, formatCivilDate, formatSnapshotTime, fullName } from "../lib/format";
import { refreshSnapshot } from "../lib/sync";
import { Notice } from "../ui/Notice";
import { AdminShell, useDeskData } from "./AdminShell";

type Hit = { patient: PatientRecord; registration: RegistrationRecord; day: ServiceDay | undefined };

export function AdminHome() {
  return (
    <AdminShell>
      <Search />
    </AdminShell>
  );
}

function Search() {
  useDeskData();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [downloadedAt, setDownloadedAt] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    void db.meta.get("snapshot").then((meta) => setDownloadedAt(meta?.downloadedAt ?? null));
  }, []);

  async function runSearch(value: string) {
    setSearched(true);
    const needle = value.trim().toLowerCase().replace(/\s+/g, "");
    if (!needle) {
      setHits([]);
      return;
    }
    const [patients, registrations, days] = await Promise.all([
      db.patients.toArray(),
      db.registrations.toArray(),
      db.days.toArray(),
    ]);
    let found = matchHits(patients, registrations, days, needle);
    if (found.length === 0 && navigator.onLine) {
      await refreshSnapshot().catch(() => undefined);
      const [freshPatients, freshRegistrations, freshDays] = await Promise.all([
        db.patients.toArray(),
        db.registrations.toArray(),
        db.days.toArray(),
      ]);
      found = matchHits(freshPatients, freshRegistrations, freshDays, needle);
      const meta = await db.meta.get("snapshot");
      setDownloadedAt(meta?.downloadedAt ?? null);
    }
    setHits(found);
  }

  const when = downloadedAt ? formatSnapshotTime(downloadedAt) : "esta sesión";

  return (
    <section className="stack">
      <div className="search-panel stack">
        <h1>Buscar paciente</h1>
        <label className="field">
          <span className="field-label">Cédula o nombre</span>
          <input
            className="search"
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              void runSearch(event.target.value);
            }}
          />
        </label>
      </div>
      {searched && query.trim() && hits.length === 0 ? (
        <Notice>
          {navigator.onLine ? "No hay un registro activo con esos datos en la copia actual." : snapshotMiss(when)}
        </Notice>
      ) : null}
      <ul className="result-list">
        {hits.map((hit) => (
          <li key={hit.registration.id}>
            <Link className="result-link" to={`/admin/paciente/${hit.patient.id}`}>
              <span className="result-name">{fullName(hit.patient)}</span>
              <span>
                {cedulaLabel(hit.patient.identifier_value, hit.patient.identifier_complement)}
                {hit.day ? ` · ${formatCivilDate(hit.day.service_date)}` : ""}
              </span>
              {hit.registration.ticket_number ? (
                <span className="chip">N.º {hit.registration.ticket_number}</span>
              ) : (
                <span className="chip chip-warn">provisional</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function matchHits(
  patients: PatientRecord[],
  registrations: RegistrationRecord[],
  days: ServiceDay[],
  needle: string,
): Hit[] {
  return patients.flatMap((patient) => {
    const cedula = `${patient.identifier_value}${patient.identifier_complement}`.toLowerCase();
    const name = fullName(patient).toLowerCase().replace(/\s+/g, "");
    if (!cedula.includes(needle) && !name.includes(needle)) return [];
    return registrations
      .filter((registration) => registration.patient_id === patient.id && registration.status === "active")
      .map((registration) => ({
        patient,
        registration,
        day: days.find((day) => day.id === registration.service_day_id),
      }));
  });
}
