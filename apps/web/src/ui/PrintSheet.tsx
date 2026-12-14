import { COPY, formatSecretCode, normalizeSecretCode } from "@mmi/shared";
import type { ReactNode } from "react";
import { formatCivilDate } from "../lib/format";
import { BrandMark } from "./BrandMark";

export type PrintSheetVariant = "arrival" | "registration" | "provisional";

export function PrintSheet({
  patientName,
  cedula,
  serviceDate,
  ticketNumber,
  secretCode,
  variant,
  extra,
  actions,
}: {
  patientName: string;
  cedula: string;
  serviceDate: string;
  ticketNumber?: number | null;
  secretCode?: string | null;
  variant: PrintSheetVariant;
  extra?: ReactNode;
  actions?: ReactNode;
}) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(serviceDate) ? formatCivilDate(serviceDate) : serviceDate;
  const grouped = secretCode ? formatSecretCode(normalizeSecretCode(secretCode)) : "";

  return (
    <article className="sheet stack">
      {patientName ? <BrandMark size="print" /> : null}
      {patientName ? <h1>{patientName}</h1> : null}
      {cedula ? <p>Cédula: {cedula}</p> : null}
      {serviceDate ? <p>Día: {day}</p> : null}
      {variant === "provisional" ? <p>{COPY.provisionalLine}</p> : <p>Número: {ticketNumber}</p>}
      {variant === "registration" && grouped ? <p className="secret">{grouped}</p> : null}
      {variant === "registration" ? <p>{COPY.takePhoto}</p> : null}
      <p>{COPY.staffWillSearch}</p>
      {extra}
      {actions ? <div className="row no-print">{actions}</div> : null}
    </article>
  );
}
