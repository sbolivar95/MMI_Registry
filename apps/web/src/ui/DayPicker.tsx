import { placesLeft } from "@mmi/shared";
import { formatCivilDate } from "../lib/format";

export type OpenDay = { service_date: string; remaining: number };

export function DayPicker({
  days,
  value,
  onChange,
  exclude,
  error,
  name = "service_date",
  legend = "Elija el día",
  allowOverCapacity = false,
  optional = false,
}: {
  days: OpenDay[];
  value: string;
  onChange: (date: string) => void;
  exclude?: string | string[];
  error?: string;
  name?: string;
  legend?: string;
  allowOverCapacity?: boolean;
  optional?: boolean;
}) {
  const skipped = new Set(exclude == null ? [] : Array.isArray(exclude) ? exclude : [exclude]);
  const options = days.filter(
    (day) => !skipped.has(day.service_date) && (allowOverCapacity || day.remaining > 0),
  );
  return (
    <fieldset className="day-grid">
      <legend>{legend}</legend>
      {optional ? <p className="muted">Puede guardar el registro y asignar el día después.</p> : null}
      {optional ? (
        <label className="day-option">
          <span>
            <strong>Todavía no hay día</strong>
          </span>
          <input
            type="radio"
            name={name}
            value=""
            checked={value === ""}
            onChange={() => onChange("")}
            aria-invalid={error ? true : undefined}
          />
        </label>
      ) : null}
      {options.length === 0 && !optional ? <p>No hay días con lugares en este momento.</p> : null}
      {options.map((day) => (
        <label className="day-option" key={day.service_date}>
          <span>
            <strong>{formatCivilDate(day.service_date)}</strong>
            <br />
            {placesLeft(day.remaining)}
          </span>
          <input
            type="radio"
            name={name}
            value={day.service_date}
            checked={value === day.service_date}
            onChange={() => onChange(day.service_date)}
            aria-invalid={error ? true : undefined}
          />
        </label>
      ))}
      {error ? <p className="field-error">{error}</p> : null}
    </fieldset>
  );
}
