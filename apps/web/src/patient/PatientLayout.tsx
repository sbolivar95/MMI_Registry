import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { COPY } from "@mmi/shared";

export function PatientLayout({
  step,
  title,
  next,
  children,
}: {
  step?: string;
  title: string;
  next?: string;
  children: ReactNode;
}) {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <div className="patient-shell">
      <main className="patient-main">
        <p className="no-print">
          <Link to="/">Inicio</Link>
        </p>
        {step ? <p className="step">{step}</p> : null}
        <h1>{title}</h1>
        {next ? <p className="lede">{next}</p> : null}
        {offline ? <p className="error">{COPY.patientOffline}</p> : children}
      </main>
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label>
      {label}
      {children}
    </label>
  );
}
