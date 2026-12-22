import { COPY, placesLeft } from "@mmi/shared";
import { useState } from "react";
import { formatCivilDate } from "../lib/format";
import { Dialog } from "./Dialog";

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
  inline = false,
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
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const skipped = new Set(exclude == null ? [] : Array.isArray(exclude) ? exclude : [exclude]);
  const options = days.filter(
    (day) => !skipped.has(day.service_date) && (allowOverCapacity || day.remaining > 0),
  );
  const selectedLabel = value
    ? formatCivilDate(value)
    : optional
      ? COPY.noDayYet
      : COPY.chooseDay;
  const emptyRequired = options.length === 0 && !optional;

  function pick(date: string) {
    onChange(date);
    setOpen(false);
  }

  const list = (
    <DayOptions
      optional={optional}
      options={options}
      value={value}
      name={name}
      error={error}
      onChange={inline ? onChange : pick}
    />
  );

  if (inline) {
    return (
      <fieldset className="day-grid">
        <legend>{legend}</legend>
        {optional ? <p className="muted">{COPY.dayOptionalHint}</p> : null}
        {list}
        {error ? <p className="field-error">{error}</p> : null}
      </fieldset>
    );
  }

  return (
    <fieldset className="day-choice">
      <legend>{legend}</legend>
      {optional ? <p className="muted">{COPY.dayOptionalHint}</p> : null}
      {emptyRequired ? <p>No hay días con lugares en este momento.</p> : (
        <div className="day-choice-summary">
          <p className="day-choice-value">{selectedLabel}</p>
          <button
            className="secondary"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            {COPY.openDays}
          </button>
        </div>
      )}
      {error ? <p className="field-error">{error}</p> : null}
      {open ? (
        <Dialog title={legend} onClose={() => setOpen(false)}>
          <div className="day-grid">{list}</div>
          <div className="dialog-actions">
            <button className="secondary" type="button" onClick={() => setOpen(false)}>
              Volver
            </button>
          </div>
        </Dialog>
      ) : null}
    </fieldset>
  );
}

function DayOptions({
  optional,
  options,
  value,
  name,
  error,
  onChange,
}: {
  optional: boolean;
  options: OpenDay[];
  value: string;
  name: string;
  error?: string;
  onChange: (date: string) => void;
}) {
  return (
    <>
      {optional ? (
        <label className="day-option">
          <span>
            <strong>{COPY.noDayYet}</strong>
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
    </>
  );
}
