import { COPY } from "@mmi/shared";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { BrandMark } from "../ui/BrandMark";
import { Notice } from "../ui/Notice";
import { useOnline } from "../ui/useOnline";

export function PatientLayout({
  step,
  title,
  next,
  brandSize = "patient",
  wide = false,
  children,
}: {
  step?: string;
  title: string;
  next?: string;
  brandSize?: "start" | "patient";
  wide?: boolean;
  children: ReactNode;
}) {
  const online = useOnline();
  const atHome = useLocation().pathname === "/";

  return (
    <div className="patient-shell">
      <main className={wide ? "patient-main wide" : "patient-main"}>
        <div className="patient-panel">
          <div className="patient-brand">
            <BrandMark size={brandSize} />
            <p className="patient-kicker">Registro hospitalario</p>
          </div>
          {atHome ? null : (
            <p className="patient-home no-print">
              <Link to="/">Inicio</Link>
            </p>
          )}
          {step ? <p className="step">{step}</p> : null}
          <h1>{title}</h1>
          {next ? <p className="lede">{next}</p> : null}
          {online ? children : <Notice>{COPY.patientOffline}</Notice>}
        </div>
        {atHome ? (
          <p className="patient-staff-access no-print">
            <Link to="/admin">Acceso del personal</Link>
          </p>
        ) : null}
        <p className="patient-footer no-print">Medical Ministry International</p>
      </main>
    </div>
  );
}
