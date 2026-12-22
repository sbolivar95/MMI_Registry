import { COPY, civilDateRange, eventMarkedCount, formatListCode, todayInLaPaz } from "@mmi/shared";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { db, type PatientRecord, type RegistrationRecord, type RegistryEvent, type ServiceDay } from "../lib/db";
import { formatCivilDate, fullName, identityLabel } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { matchesStaffSearch } from "../lib/search";
import { deviceFields, refreshSnapshot, submitMutation } from "../lib/sync";
import { Field } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { AdminShell, RequireKey, useDeskData, useStaff } from "./AdminShell";

export function EventsPage() {
  return (
    <AdminShell>
      <RequireKey permission={["days.manage", "capacity.manage"]}>
        <Events />
      </RequireKey>
    </AdminShell>
  );
}

function Events() {
  const { eventId } = useParams();
  const version = useDeskData();
  const [events, setEvents] = useState<RegistryEvent[]>([]);
  const [days, setDays] = useState<ServiceDay[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const pulled = useRef(false);

  useEffect(() => {
    void (async () => {
      if (navigator.onLine && !pulled.current) {
        pulled.current = true;
        try {
          await refreshSnapshot();
          window.dispatchEvent(new Event("mmi-desk"));
        } catch {
          /* Keep the copy already on this device. */
        }
      }
      const [eventRows, dayRows, registrationRows, patientRows] = await Promise.all([
        db.events.toArray(),
        db.days.toArray(),
        db.registrations.toArray(),
        db.patients.toArray(),
      ]);
      setEvents(eventRows.slice().sort((a, b) => a.start_date.localeCompare(b.start_date)));
      setDays(dayRows);
      setRegistrations(registrationRows);
      setPatients(patientRows);
    })();
  }, [version]);

  const current = events.find((event) => event.id === eventId);
  if (eventId && current) {
    return (
      <EventDetail
        event={current}
        days={days.filter((day) => day.event_id === current.id)}
        registrations={registrations.filter((row) => row.event_id === current.id && row.status === "active")}
        patients={patients}
      />
    );
  }

  return <EventList events={events} days={days} />;
}

function EventList({ events, days }: { events: RegistryEvent[]; days: ServiceDay[] }) {
  const { can } = useStaff();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const today = todayInLaPaz();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [registrationDates, setRegistrationDates] = useState<string[]>([]);
  const range = useMemo(() => civilDateRange(startDate, endDate), [startDate, endDate]);

  useEffect(() => {
    setRegistrationDates((current) => current.filter((day) => range.includes(day)));
  }, [range]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const capacity = Number(data.get("default_capacity"));
    if (!name) {
      setError("Escriba el nombre del evento.");
      return;
    }
    if (!startDate || !endDate) {
      setError("Elija el inicio y el fin del evento.");
      return;
    }
    if (endDate < startDate) {
      setError("La fecha de fin debe ser posterior al inicio.");
      return;
    }
    if (registrationDates.length === 0) {
      setError(COPY.eventNeedRegistrationDay);
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      setError("La capacidad debe ser al menos 1.");
      return;
    }
    setError(null);
    try {
      const result = await submitMutation("create_event", {
        name,
        start_date: startDate,
        end_date: endDate,
        registration_dates: registrationDates.slice().sort(),
        default_capacity: capacity,
        ...(await deviceFields()),
      });
      form.reset();
      setStartDate("");
      setEndDate("");
      setRegistrationDates([]);
      const id = result && typeof result === "object" && "id" in result ? String(result.id) : "";
      if (id) navigate(`/admin/eventos/${id}`);
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo crear el evento.");
    }
  }

  return (
    <section className="stack">
      <h1>{COPY.eventsTitle}</h1>
      {error ? <Notice>{error}</Notice> : null}
      {can("days.manage") ? (
        <form className="desk-card stack" onSubmit={(event) => void onCreate(event)} noValidate>
          <p className="muted">{COPY.eventHint}</p>
          <Field label={COPY.eventName}>
            <input name="name" required maxLength={80} />
          </Field>
          <div className="event-create-fields">
            <Field label={COPY.eventStart}>
              <input
                name="start_date"
                type="date"
                min={today}
                required
                value={startDate}
                onChange={(change) => setStartDate(change.target.value)}
              />
            </Field>
            <Field label={COPY.eventEnd}>
              <input
                name="end_date"
                type="date"
                min={startDate || today}
                required
                value={endDate}
                onChange={(change) => setEndDate(change.target.value)}
              />
            </Field>
            <Field label={COPY.eventDefaultCupo}>
              <input name="default_capacity" type="number" min={1} defaultValue={20} required />
            </Field>
          </div>
          <fieldset className="date-set">
            <legend>{COPY.eventRegistrationDays}</legend>
            <p className="muted">{COPY.eventRegistrationHint}</p>
            {range.length === 0 ? <p className="muted">{COPY.eventPickRange}</p> : null}
            {range.length > 0 ? (
              <>
                <div className="date-set-toolbar">
                  <button className="secondary compact" type="button" onClick={() => setRegistrationDates(range.slice())}>
                    {COPY.eventMarkAll}
                  </button>
                  <button className="secondary compact" type="button" onClick={() => setRegistrationDates([])}>
                    {COPY.eventClearDays}
                  </button>
                </div>
                <p className="muted date-set-count">{eventMarkedCount(registrationDates.length, range.length)}</p>
                <RegistrationCalendars
                  range={range}
                  selected={registrationDates}
                  onToggle={(day) =>
                    setRegistrationDates((current) =>
                      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort(),
                    )
                  }
                />
              </>
            ) : null}
          </fieldset>
          <button className="primary compact" type="submit">
            {COPY.createEvent}
          </button>
        </form>
      ) : null}
      {events.length === 0 ? <p className="muted">Todavía no hay eventos.</p> : null}
      <div className="desk-table-wrap">
        <table className="desk-table">
          <thead>
            <tr>
              <th>Evento</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>{COPY.eventRegistrationDays}</th>
              <th>Días</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td data-label="Evento">{event.name}</td>
                <td data-label="Inicio">{formatCivilDate(event.start_date)}</td>
                <td data-label="Fin">{formatCivilDate(event.end_date)}</td>
                <td data-label={COPY.eventRegistrationDays}>{event.registration_dates?.length ?? 0}</td>
                <td data-label="Días">{days.filter((day) => day.event_id === event.id).length}</td>
                <td data-label="Acción">
                  <Link className="secondary compact" to={`/admin/eventos/${event.id}`}>
                    Abrir
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EventDetail({
  event,
  days,
  registrations,
  patients,
}: {
  event: RegistryEvent;
  days: ServiceDay[];
  registrations: RegistrationRecord[];
  patients: PatientRecord[];
}) {
  const { can } = useStaff();
  const [error, setError] = useState<string | null>(null);
  const [listDay, setListDay] = useState("");
  const [listLetter, setListLetter] = useState("");
  const [query, setQuery] = useState("");
  const markedDates = useMemo(() => {
    const dates = event.registration_dates?.length
      ? event.registration_dates
      : days.map((day) => day.service_date);
    return dates.slice().sort();
  }, [event.registration_dates, days]);
  const rows = useMemo(
    () =>
      days
        .slice()
        .sort((a, b) => a.service_date.localeCompare(b.service_date))
        .map((day) => ({
          ...day,
          letter: letterForDate(markedDates, day.service_date),
          active: registrations.filter((row) => row.service_day_id === day.id).length,
        })),
    [days, registrations, markedDates],
  );

  async function run(name: "open_service_day" | "close_service_day" | "set_capacity", args: Record<string, unknown>) {
    setError(null);
    try {
      await submitMutation(name, { ...args, ...(await deviceFields()) });
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el día.");
    }
  }

  const listRows = registrations
    .filter((row) => {
      if (listLetter && row.list_letter !== listLetter) return false;
      if (listDay) {
        const day = days.find((item) => item.id === row.service_day_id);
        if (day?.service_date !== listDay) return false;
      }
      const patient = patients.find((item) => item.id === row.patient_id);
      if (!patient) return !query.trim();
      return matchesStaffSearch(
        {
          given_names: patient.given_names,
          first_surname: patient.first_surname,
          second_surname: patient.second_surname,
          identifier_value: patient.identifier_type === "none" ? "" : patient.identifier_value,
          identifier_complement: patient.identifier_complement,
          list_code: formatListCode(row.list_letter, row.list_number),
        },
        query,
      );
    })
    .slice()
    .sort((a, b) => {
      const letter = (a.list_letter ?? "").localeCompare(b.list_letter ?? "");
      if (letter !== 0) return letter;
      return (a.list_number ?? 0) - (b.list_number ?? 0);
    });

  return (
    <section className="stack">
      <p>
        <Link to="/admin/eventos">← Eventos</Link>
      </p>
      <h1>{event.name}</h1>
      <p className="muted">
        {formatCivilDate(event.start_date)} — {formatCivilDate(event.end_date)}. {COPY.eventRegistrationDays}:{" "}
        {markedDates.length}.
      </p>
      {error ? <Notice>{error}</Notice> : null}
      <p className="muted">{COPY.onlineCupoHint}</p>
      <div className="desk-table-wrap">
        <table className="desk-table">
          <thead>
            <tr>
              <th>Lista</th>
              <th>Día</th>
              <th>Activos</th>
              <th>Cupo</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((day) => (
              <tr key={day.id}>
                <td data-label="Lista">{day.letter || "—"}</td>
                <td data-label="Día">{formatCivilDate(day.service_date)}</td>
                <td data-label="Activos">{day.active}</td>
                <td data-label="Cupo">
                  {can("capacity.manage") ? (
                    <input
                      form={`day-${day.id}`}
                      name="capacity"
                      type="number"
                      min={1}
                      defaultValue={day.capacity}
                      aria-label={`Cupo del ${day.service_date}`}
                      className="day-cupo-input"
                    />
                  ) : (
                    day.capacity
                  )}
                </td>
                <td data-label="Estado">{day.status === "open" ? "Abierto" : "Cerrado"}</td>
                <td className="day-actions" data-label="Acción">
                  <form
                    id={`day-${day.id}`}
                    className="day-row-actions"
                    onSubmit={(formEvent) => {
                      formEvent.preventDefault();
                      const capacity = Number(new FormData(formEvent.currentTarget).get("capacity"));
                      if (!Number.isInteger(capacity) || capacity < 1) {
                        setError("La capacidad debe ser al menos 1.");
                        return;
                      }
                      void run("set_capacity", { service_date: day.service_date, capacity });
                    }}
                  >
                    {can("days.manage") ? (
                      day.status === "open" ? (
                        <button
                          className="secondary compact"
                          type="button"
                          onClick={() => void run("close_service_day", { service_date: day.service_date })}
                        >
                          Cerrar
                        </button>
                      ) : (
                        <button
                          className="secondary compact"
                          type="button"
                          onClick={() =>
                            void run("open_service_day", { service_date: day.service_date, capacity: day.capacity })
                          }
                        >
                          Abrir
                        </button>
                      )
                    ) : null}
                    {can("capacity.manage") ? (
                      <button className="secondary compact" type="submit">
                        {COPY.updateCupo}
                      </button>
                    ) : null}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>{COPY.eventList}</h2>
      <form
        className="search-bar"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Field label="Cédula o nombre">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
        </Field>
      </form>
      <Field label="Filtrar por lista">
        <select value={listLetter} onChange={(change) => setListLetter(change.target.value)}>
          <option value="">Todo el evento</option>
          {markedDates.map((date, index) => (
            <option key={date} value={letterForIndex(index)}>
              Lista {letterForIndex(index)} · {formatCivilDate(date)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Filtrar por día de visita">
        <select value={listDay} onChange={(change) => setListDay(change.target.value)}>
          <option value="">Todo el evento</option>
          {rows.map((day) => (
            <option key={day.id} value={day.service_date}>
              {day.letter ? `${day.letter} · ` : ""}
              {formatCivilDate(day.service_date)}
            </option>
          ))}
        </select>
      </Field>
      <div className="desk-table-wrap">
        <table className="desk-table">
          <thead>
            <tr>
              <th>{COPY.listCode}</th>
              <th>Nombre</th>
              <th>Cédula</th>
              <th>Día de visita</th>
            </tr>
          </thead>
          <tbody>
            {listRows.map((row) => {
              const patient = patients.find((item) => item.id === row.patient_id);
              const day = days.find((item) => item.id === row.service_day_id);
              return (
                <tr key={row.id}>
                  <td data-label={COPY.listCode}>{formatListCode(row.list_letter, row.list_number) || "—"}</td>
                  <td data-label="Nombre">
                    {patient ? (
                      <Link to={`/admin/paciente/${patient.id}`}>{fullName(patient)}</Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td data-label="Cédula">
                    {patient
                      ? identityLabel(patient.identifier_value, patient.identifier_complement, patient.identifier_type)
                      : "—"}
                  </td>
                  <td data-label="Día de visita">{day ? formatCivilDate(day.service_date) : COPY.noCurrentCupo}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {listRows.length === 0 ? (
        <p className="muted">
          {query.trim() ? COPY.staffPatientMiss : "Todavía no hay personas en esta lista."}
        </p>
      ) : null}
    </section>
  );
}

function letterForIndex(index: number) {
  return String.fromCharCode(65 + Math.min(index, 25));
}

function RegistrationCalendars({
  range,
  selected,
  onToggle,
}: {
  range: string[];
  selected: string[];
  onToggle: (day: string) => void;
}) {
  const months = useMemo(() => groupRangeByMonth(range), [range]);
  return (
    <div className="date-cals">
      {months.map((group) => (
        <MonthCalendar key={group.month} days={group.days} selected={selected} onToggle={onToggle} />
      ))}
    </div>
  );
}

function MonthCalendar({
  days,
  selected,
  onToggle,
}: {
  days: string[];
  selected: string[];
  onToggle: (day: string) => void;
}) {
  const cells = useMemo(() => calendarCells(days), [days]);
  return (
    <div className="date-cal-month">
      <h2 className="date-cal-heading">{formatMonthHeading(days[0])}</h2>
      <div className="date-cal">
        {COPY.eventWeekdaysShort.map((label) => (
          <div key={label} className="date-cal-dow">
            {label}
          </div>
        ))}
        {cells.map((day, index) =>
          day ? (
            <label key={day} className={selected.includes(day) ? "date-cell is-marked" : "date-cell"}>
              <input
                type="checkbox"
                checked={selected.includes(day)}
                aria-label={formatCivilDate(day)}
                onChange={() => onToggle(day)}
              />
              <span className="date-cell-letter" aria-hidden="true">
                {selected.includes(day) ? letterForIndex(selected.indexOf(day)) : "\u00a0"}
              </span>
              <span className="date-cell-num">{dayNumber(day)}</span>
            </label>
          ) : (
            <div key={`pad-${index}`} className="date-cell-pad" />
          ),
        )}
      </div>
    </div>
  );
}

function groupRangeByMonth(range: string[]): { month: string; days: string[] }[] {
  const groups: { month: string; days: string[] }[] = [];
  for (const day of range) {
    const month = day.slice(0, 7);
    const last = groups[groups.length - 1];
    if (!last || last.month !== month) groups.push({ month, days: [day] });
    else last.days.push(day);
  }
  return groups;
}

function calendarCells(days: string[]): (string | null)[] {
  const pad = weekdayMon0(days[0]);
  const cells: (string | null)[] = Array.from({ length: pad }, () => null);
  cells.push(...days);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function weekdayMon0(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day, 16, 0, 0)).getUTCDay() + 6) % 7;
}

function dayNumber(iso: string): string {
  return String(Number(iso.slice(8, 10)));
}

function formatMonthHeading(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const label = new Intl.DateTimeFormat("es-BO", {
    month: "long",
    year: "numeric",
    timeZone: "America/La_Paz",
  }).format(new Date(Date.UTC(year, month - 1, day, 16, 0, 0)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function letterForDate(dates: string[], serviceDate: string) {
  const index = dates.indexOf(serviceDate);
  return index >= 0 ? letterForIndex(index) : "";
}
