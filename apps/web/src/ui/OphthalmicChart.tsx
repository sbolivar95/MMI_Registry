import { COPY, ageYears, type StoredIntake } from "@mmi/shared";
import type { ReactNode } from "react";
import { formatChartDate } from "../lib/format";
import { BrandMark } from "./BrandMark";

function Box({
  on,
  label,
  field,
}: {
  on: boolean;
  label?: ReactNode;
  field?: string;
}) {
  return (
    <span className="chart-check">
      <span
        className={on ? "chart-box is-on" : "chart-box"}
        data-field={field}
        data-checked={on ? "true" : "false"}
      >
        {on ? "X" : ""}
      </span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}

function YesNo({
  yes,
  yesLabel,
  noLabel,
  field,
}: {
  yes: boolean;
  yesLabel: string;
  noLabel: string;
  field: string;
}) {
  return (
    <span className="chart-yesno">
      <Box on={yes} label={yesLabel} field={`${field}-yes`} />
      <Box on={!yes} label={noLabel} field={`${field}-no`} />
    </span>
  );
}

function EyeLine({ side }: { side: string }) {
  return (
    <div className="chart-eye-line">
      <span>{side}</span>
      <span className="chart-blank" data-blank="acuity" />
    </div>
  );
}

function AcuityCell({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="chart-cell chart-acuity-cell">
      <p className="chart-acuity-title">{title}</p>
      <p className="chart-acuity-sub">{subtitle}</p>
      <EyeLine side="R/D" />
      <EyeLine side="L/I" />
    </div>
  );
}

export function OphthalmicChart({
  patientName,
  cedula,
  serviceDate,
  chart,
  provisional = false,
}: {
  patientName: string;
  cedula: string;
  serviceDate?: string | null;
  chart: StoredIntake;
  provisional?: boolean;
}) {
  const age = ageYears(chart.birth_date);
  const date = serviceDate ? formatChartDate(serviceDate) : "";
  const birth = formatChartDate(chart.birth_date);

  return (
    <article className="ophthalmic-chart" aria-hidden="true">
      {provisional ? <p className="chart-provisional">{COPY.provisionalLine}</p> : null}
      <div className="chart-page">
        <header className="chart-head">
          <div className="chart-logo-cell">
            <BrandMark size="chart" />
            <p className="chart-bolivia">BOLIVIA</p>
          </div>
          <div className="chart-title-cell">
            <p>OPHTHALMIC CHART</p>
            <p>FICHA OFTALMOLOGICA</p>
          </div>
          <div className="chart-head-empty" />
        </header>

        <div className="chart-row chart-name-row">
          <div className="chart-cell chart-grow chart-inline">
            <span className="chart-label">NAME/NOMBRE:</span>
            <span className="chart-value" data-field="name">
              {patientName}
            </span>
          </div>
          <div className="chart-cell chart-date">
            <span className="chart-label">DATE/FECHA</span>
            <span className="chart-value" data-field="visit-date">
              {date}
            </span>
          </div>
        </div>

        <div className="chart-row chart-id-row">
          <div className="chart-cell">
            <div className="chart-split">
              <div>
                <p className="chart-label">DATE OF BIRTH</p>
                <p className="chart-label">FECHA DE NACIMIENTO</p>
                <p className="chart-value" data-field="birth-date">
                  {birth}
                </p>
              </div>
              <div>
                <p className="chart-label">AGE/EDAD</p>
                <p className="chart-value" data-field="age">
                  {age == null ? "" : String(age)}
                </p>
              </div>
            </div>
          </div>
          <div className="chart-cell">
            <p className="chart-label">PRESENTA ALGUNA DISCAPACIDAD ?</p>
            <YesNo yes={chart.has_disability} yesLabel="YES" noLabel="NO" field="disability" />
            <p className="chart-cual">
              <span className="chart-label">CUAL:</span>
              <span className="chart-value" data-field="disability-cual">
                {chart.has_disability ? chart.disability_detail : ""}
              </span>
            </p>
          </div>
        </div>

        <div className="chart-row chart-id-row">
          <div className="chart-cell">
            <div className="chart-split">
              <div>
                <p className="chart-label">ADDRESS / DIRECCIÓN</p>
                <p className="chart-value" data-field="address">
                  {chart.address}
                </p>
              </div>
              <div>
                <p className="chart-label">ID/CI</p>
                <p className="chart-value" data-field="cedula">
                  {cedula}
                </p>
              </div>
            </div>
          </div>
          <div className="chart-cell">
            <p className="chart-label">DO YOU HAVE GLASSES ?</p>
            <YesNo yes={chart.has_glasses} yesLabel="YES" noLabel="NO" field="glasses" />
            <p className="chart-cual">
              <span className="chart-label">CUAL:</span>
              <span className="chart-value" data-field="glasses-cual" />
            </p>
          </div>
        </div>

        <div className="chart-row">
          <div className="chart-cell">
            <div className="chart-split">
              <div>
                <p className="chart-label">OCCUPATION / OCUPACIÓN</p>
                <p className="chart-value" data-field="occupation">
                  {chart.occupation}
                </p>
              </div>
              <div>
                <p className="chart-label">GENERO</p>
                <span className="chart-yesno">
                  <Box on={chart.gender === "M"} label="M" field="gender-M" />
                  <Box on={chart.gender === "F"} label="F" field="gender-F" />
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="chart-row chart-id-row">
          <div className="chart-cell">
            <p>
              <span className="chart-label">1° CELLPHONE</span>{" "}
              <span className="chart-value" data-field="phone-primary">
                {chart.phone_primary}
              </span>
            </p>
            <p>
              <span className="chart-label">2° CELLPHONE</span>{" "}
              <span className="chart-value" data-field="phone-secondary">
                {chart.phone_secondary}
              </span>
            </p>
          </div>
          <div className="chart-cell">
            <p className="chart-label">ALLERGIES/ALERGIAS</p>
            <YesNo yes={chart.has_allergies} yesLabel="SI" noLabel="NO" field="allergies" />
            <p className="chart-cual">
              <span className="chart-label">CUAL:</span>
              <span className="chart-value" data-field="allergies-cual">
                {chart.has_allergies ? chart.allergy_detail : ""}
              </span>
            </p>
          </div>
        </div>

        <div className="chart-row chart-id-row">
          <div className="chart-cell">
            <p className="chart-section-title">Main Problem/Problema Principal:</p>
            <div className="chart-options">
              <Box
                on={chart.problem_poor_vision_far}
                label="Poor vision far/Visión pobre de lejos"
                field="poor_vision_far"
              />
              <Box
                on={chart.problem_poor_vision_near}
                label="Poor vision near/Visión pobre de cerca"
                field="poor_vision_near"
              />
              <Box on={chart.problem_blindness} label="Blindness/ Ceguera" field="blindness" />
              <Box on={chart.problem_pain} label="Pain/Dolor" field="pain" />
            </div>
          </div>
          <div className="chart-cell">
            <p className="chart-section-title">HAVE YOU HAD/HATENIDO USTED</p>
            <div className="chart-history">
              <Box
                on={chart.history_eye_surgery}
                label="Eye Surgery/Cirugía en el ojo"
                field="eye_surgery"
              />
              <Box
                on={chart.history_eye_injury}
                label="Eye Injury /Lesion en el ojo"
                field="eye_injury"
              />
              <Box on={chart.history_cataracts} label="Cataracts/Cataratas" field="cataracts" />
              <Box on={chart.history_glaucoma} label="Glaucoma/Glaucoma" field="glaucoma" />
              <Box on={chart.history_diabetes} label="Diabetes/Diabetes" field="diabetes" />
              <Box
                on={chart.history_high_blood_pressure}
                label="High blood pressure/Presion Alta"
                field="high_blood_pressure"
              />
              <span className="chart-check">
                <span
                  className={chart.history_other.trim() ? "chart-box is-on" : "chart-box"}
                  data-field="history-other"
                  data-checked={chart.history_other.trim() ? "true" : "false"}
                >
                  {chart.history_other.trim() ? "X" : ""}
                </span>
                <span>
                  Other/Otros
                  {chart.history_other.trim() ? ` ${chart.history_other.trim()}` : ""}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="chart-row chart-acuity">
          <AcuityCell title="DISTANCE (Without Glasses)" subtitle="DE LEJOS (sin lentes)" />
          <AcuityCell title="NEAR (Without Glasses)" subtitle="DE CERCA (sin lentes)" />
          <AcuityCell title="DISTANCE (With Glasses)" subtitle="DE LEJOS (Con Lentes)" />
          <AcuityCell title="NEAR (With Glasses)" subtitle="DE CERCA (Con lentes)" />
        </div>

        <div className="chart-row chart-screening">
          <div className="chart-cell chart-grow">
            <div className="chart-screening-head">
              <span className="chart-section-title">SCREENING/PANORAMA</span>
              <span>APD OD +/- OS +/-</span>
              <span>
                Screened by: <span className="chart-line" data-blank="screened-by" />
              </span>
            </div>
            <div className="chart-eyes">
              <span className="chart-eye" />
              <span className="chart-eye chart-eye-oval" />
              <span className="chart-eye chart-eye-oval" />
              <span className="chart-eye" />
            </div>
          </div>
        </div>

        <div className="chart-row chart-consult-row">
          <div className="chart-cell">
            <p className="chart-section-title">CONSULTING/CONSULTA:</p>
            <p>
              IOP <span className="chart-inline-label">OD</span>
              <span className="chart-line" data-blank="iop-od" />
              <span className="chart-inline-label">OS</span>
              <span className="chart-line" data-blank="iop-os" />
            </p>
            <p>
              Dilated Time: <span className="chart-inline-label">OD</span>
              <span className="chart-line" data-blank="dilated-od" />
              <span className="chart-inline-label">OS</span>
              <span className="chart-line" data-blank="dilated-os" />
            </p>
            <p>
              <strong>Fundus:</strong> OD wnl / red reflex / no view
            </p>
            <p className="chart-indent">OS wnl / red reflex / no view</p>
            <p className="chart-suggest">
              Suggest Surgery <span className="chart-line chart-line-wide" data-blank="surgery" /> OD
              OS
            </p>
            <p>
              Ophthalmologist: <span className="chart-line chart-line-wide" data-blank="ophthalmologist" />
            </p>
          </div>
          <div className="chart-cell">
            <p className="chart-section-title">GLASSES/LENTES</p>
            <p className="chart-rx">
              R/D <span className="chart-line" data-blank="rx-od-sph" /> -{" "}
              <span className="chart-line" data-blank="rx-od-cyl" /> x{" "}
              <span className="chart-line" data-blank="rx-od-axis" />
            </p>
            <p className="chart-rx">
              L/I <span className="chart-line" data-blank="rx-os-sph" /> -{" "}
              <span className="chart-line" data-blank="rx-os-cyl" /> x{" "}
              <span className="chart-line" data-blank="rx-os-axis" />
            </p>
            <p>
              Add/Mas: <span className="chart-line chart-line-wide" data-blank="rx-add" />
            </p>
          </div>
        </div>

        <div className="chart-ks">
          <div className="chart-ks-col">
            <p className="chart-ks-head">R/D (OD)</p>
            <p>
              <span className="chart-ks-key">Ks</span> <span className="chart-blank" data-blank="ks-od" />
            </p>
            <p>
              <span className="chart-ks-key">As</span> <span className="chart-blank" data-blank="as-od" />
            </p>
            <p>
              <span className="chart-ks-key">IOL</span> <span className="chart-blank" data-blank="iol-od" />
            </p>
          </div>
          <div className="chart-ks-col">
            <p className="chart-ks-head">L (OS)</p>
            <p>
              <span className="chart-blank" data-blank="ks-os" />
            </p>
            <p>
              <span className="chart-blank" data-blank="as-os" />
            </p>
            <p>
              <span className="chart-blank" data-blank="iol-os" />
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
