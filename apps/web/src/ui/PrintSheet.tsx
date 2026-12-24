import { COPY, formatSecretCode, normalizeSecretCode } from "@mmi/shared";
import type { ReactNode } from "react";
import { formatCivilDate } from "../lib/format";
import { BrandMark } from "./BrandMark";

export type PrintSheetVariant = "arrival" | "registration" | "provisional";

export function PrintSheet({
  patientName,
  cedula,
  serviceDate,
  nextServiceDate,
  visitReason,
  secretCode,
  listCode,
  variant,
  extra,
  actions,
  hideVisitOnScreen = false,
}: {
  patientName: string;
  cedula: string;
  serviceDate: string;
  nextServiceDate?: string | null;
  visitReason?: string | null;
  secretCode?: string | null;
  listCode?: string | null;
  variant: PrintSheetVariant;
  extra?: ReactNode;
  actions?: ReactNode;
  hideVisitOnScreen?: boolean;
}) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(serviceDate) ? formatCivilDate(serviceDate) : serviceDate;
  const nextDay =
    nextServiceDate && /^\d{4}-\d{2}-\d{2}$/.test(nextServiceDate)
      ? formatCivilDate(nextServiceDate)
      : nextServiceDate;
  const grouped = secretCode ? formatSecretCode(normalizeSecretCode(secretCode)) : "";

  return (
    <article className="sheet stack print-hoja">
      {patientName ? <BrandMark size="print" /> : null}
      {patientName ? <h1>{patientName}</h1> : null}
      {cedula ? <p>Cédula: {cedula}</p> : null}
      {serviceDate || nextDay || visitReason ? (
        <div className={hideVisitOnScreen ? "print-only" : undefined}>
          {serviceDate ? <p>Día: {day}</p> : null}
          {nextDay ? (
            <p>
              {COPY.nextVisit}: {nextDay}
            </p>
          ) : null}
          {visitReason ? (
            <p>
              {COPY.visitReason}: {visitReason}
            </p>
          ) : null}
        </div>
      ) : null}
      {listCode ? (
        <p>
          {COPY.listCode}: {listCode}
        </p>
      ) : null}
      {variant === "provisional" ? <p>{COPY.provisionalLine}</p> : null}
      {variant === "registration" && grouped ? <p className="secret">{grouped}</p> : null}
      {variant === "registration" ? <p>{COPY.takePhoto}</p> : null}
      {extra}
      {actions ? <div className="row no-print">{actions}</div> : null}
    </article>
  );
}
