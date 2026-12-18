import { useEffect, useState, type FormEvent } from "react";
import { db } from "../lib/db";
import { formatCivilDate } from "../lib/format";
import { RpcError } from "../lib/rpc";
import { deviceFields, submitMutation } from "../lib/sync";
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
    const form = new FormData(event.currentTarget);
    void run("open_service_day", {
      service_date: String(form.get("service_date")),
      capacity: Number(form.get("capacity")),
    });
    event.currentTarget.reset();
  }

  return (
    <section className="stack">
      <h1>Días y cupos</h1>
      {error ? <Notice>{error}</Notice> : null}
      {can("days.manage") ? (
        <form className="desk-card row" onSubmit={onCreate}>
          <label>
            Fecha
            <input name="service_date" type="date" required />
          </label>
          <label>
            Cupos
            <input name="capacity" type="number" min={1} defaultValue={20} required />
          </label>
          <button className="primary" type="submit">
            Abrir día
          </button>
        </form>
      ) : null}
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
                  <form
                    className="row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const capacity = Number(new FormData(event.currentTarget).get("capacity"));
                      void run("set_capacity", { service_date: day.service_date, capacity });
                    }}
                  >
                    <input
                      name="capacity"
                      type="number"
                      min={day.active}
                      defaultValue={day.capacity}
                      aria-label={`Cupo del ${day.service_date}`}
                    />
                    <button className="secondary" type="submit">
                      Guardar cupo
                    </button>
                  </form>
                ) : (
                  day.capacity
                )}
              </td>
              <td data-label="Estado">{day.status === "open" ? "Abierto" : "Cerrado"}</td>
              <td data-label="Acción">
                {can("days.manage") ? (
                  day.status === "open" ? (
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => void run("close_service_day", { service_date: day.service_date })}
                    >
                      Cerrar
                    </button>
                  ) : (
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => void run("open_service_day", { service_date: day.service_date, capacity: day.capacity })}
                    >
                      Abrir
                    </button>
                  )
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
