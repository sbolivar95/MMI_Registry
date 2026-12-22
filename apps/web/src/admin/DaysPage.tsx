import { COPY, todayInLaPaz } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { db } from "../lib/db";
import { formatCivilDate } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
import { Field } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { AdminShell, RequireKey, useDeskData, useStaff } from "./AdminShell";

export function DaysPage() {
  return (
    <AdminShell>
      <RequireKey permission={["days.manage", "capacity.manage"]}>
        <Days />
      </RequireKey>
    </AdminShell>
  );
}

function Days() {
  const version = useDeskData();
  const { can } = useStaff();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof load>>>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [days, registrations] = await Promise.all([db.days.toArray(), db.registrations.toArray()]);
    return days
      .slice()
      .sort((a, b) => a.service_date.localeCompare(b.service_date))
      .map((day) => ({
        ...day,
        active: registrations.filter((row) => row.service_day_id === day.id && row.status === "active").length,
      }));
  }

  useEffect(() => {
    void load().then(setRows);
  }, [version]);

  async function run(name: "open_service_day" | "close_service_day" | "set_capacity", args: Record<string, unknown>) {
    setError(null);
    try {
      await submitMutation(name, { ...args, ...(await deviceFields()) });
      setRows(await load());
    } catch (caught) {
      setError(caught instanceof RpcError ? caught.message : "No se pudo guardar el día.");
    }
  }

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const serviceDate = String(new FormData(form).get("service_date") ?? "");
    const capacity = Number(new FormData(form).get("capacity"));
    const today = todayInLaPaz();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(serviceDate) || serviceDate < today) {
      setError(COPY.followUpPast);
      return;
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      setError("La capacidad debe ser al menos 1.");
      return;
    }
    const existing = rows.find((day) => day.service_date === serviceDate);
    if (existing?.status === "open") {
      setError(COPY.dayAlreadyOpen);
      return;
    }
    void run("open_service_day", { service_date: serviceDate, capacity });
    form.reset();
  }

  function onUpdateCapacity(event: FormEvent<HTMLFormElement>, serviceDate: string) {
    event.preventDefault();
    const capacity = Number(new FormData(event.currentTarget).get("capacity"));
    if (!Number.isInteger(capacity) || capacity < 1) {
      setError("La capacidad debe ser al menos 1.");
      return;
    }
    void run("set_capacity", { service_date: serviceDate, capacity });
  }

  return (
    <section className="stack">
      <h1>Días y cupos</h1>
      {error ? <Notice>{error}</Notice> : null}
      {can("days.manage") ? (
        <form className="desk-card stack" onSubmit={onCreate} noValidate>
          <p className="muted">{COPY.onlineCupoHint}</p>
          <p className="muted">{COPY.openDayHint}</p>
          <div className="row">
            <Field label="Fecha">
              <input name="service_date" type="date" min={todayInLaPaz()} required />
            </Field>
            <Field label="Cupos">
              <input name="capacity" type="number" min={1} defaultValue={20} required />
            </Field>
            <button className="primary compact" type="submit">
              Abrir día
            </button>
          </div>
        </form>
      ) : (
        <p className="muted">{COPY.onlineCupoHint}</p>
      )}
      <div className="desk-table-wrap">
        <table className="desk-table">
          <thead>
            <tr>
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
                    onSubmit={(event) => onUpdateCapacity(event, day.service_date)}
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
    </section>
  );
}
