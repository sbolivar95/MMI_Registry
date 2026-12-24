import { COPY, storedIntake } from "@mmi/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PatientFilePage } from "../admin/PatientFilePage";
import { printWithMode } from "../lib/print";
import { OphthalmicChart } from "../ui/OphthalmicChart";

const chartInput = {
  birth_date: "1962-03-14",
  has_disability: true,
  disability_detail: "Visual",
  address: "Calle 1",
  occupation: "Comerciante",
  has_glasses: true,
  gender: "F" as const,
  phone_primary: "70000000",
  phone_secondary: "71111111",
  has_allergies: true,
  allergy_detail: "Penicilina",
  main_problems: ["poor_vision_far", "pain"],
  history: ["cataracts"],
  history_other: "Migraña",
};

const chart = storedIntake(chartInput);

const snapshot = {
  id: "snapshot",
  downloadedAt: "2026-12-11T13:40:00.000Z",
  deviceId: "device-id",
  localSequence: 1,
  profile: {
    id: "staff-1",
    email: "ana@hospital.example",
    display_name: "Ana",
    is_super_admin: false,
    permissions: ["patients.search", "patients.register", "patients.print"],
  },
};

const patient = {
  id: "p1",
  given_names: "María",
  first_surname: "López",
  second_surname: null,
  identifier_type: "cedula" as const,
  identifier_value: "1234567",
  identifier_complement: "",
  email: null,
  chart,
  local: false,
  localKey: null,
};

const registration = {
  id: "r1",
  patient_id: "p1",
  service_day_id: "d1",
  status: "active" as const,
  ticket_number: 4,
  version: 1,
  source: "staff",
  provisional_ref: null,
  local: false,
  localKey: null,
};

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: { user: { id: "staff-1", email: "ana@hospital.example" } },
        },
      }),
      signOut: vi.fn(),
    },
  },
}));

vi.mock("../lib/sync", () => ({
  replayQueue: vi.fn(async () => undefined),
  refreshSnapshot: vi.fn(async () => undefined),
  deviceFields: vi.fn(async () => ({
    idempotency_key: "8d8a5c3e-1b7a-4e2d-9c4a-6f0b1d2e3a4c",
    device_id: "device-id",
    client_timestamp: "2026-12-14T12:00:00.000Z",
  })),
  submitMutation: vi.fn(),
}));

vi.mock("../lib/db", () => ({
  db: {
    meta: { get: vi.fn(async () => snapshot) },
    outbox: {
      where: () => ({
        anyOf: () => ({ count: async () => 0 }),
        equals: () => ({ count: async () => 0 }),
      }),
    },
    printOnce: { toArray: vi.fn(async () => []), delete: vi.fn() },
    patients: { get: vi.fn(async () => patient) },
    registrations: {
      where: () => ({
        equals: () => ({
          toArray: async () => [registration],
          filter: () => ({
            first: async () => registration,
          }),
        }),
      }),
      toArray: async () => [registration],
    },
    days: {
      get: vi.fn(async () => ({
        id: "d1",
        service_date: "2026-12-15",
        capacity: 20,
        status: "open",
        local: false,
        localKey: null,
      })),
      toArray: async () => [
        {
          id: "d1",
          service_date: "2026-12-15",
          capacity: 20,
          status: "open",
          local: false,
          localKey: null,
        },
      ],
    },
  },
}));

function field(name: string) {
  return document.querySelector(`[data-field="${name}"]`);
}

describe("ophthalmic chart", () => {
  it("fills registration answers and leaves the doctor exam blank", () => {
    render(
      <OphthalmicChart
        patientName="María López"
        cedula="1234567"
        serviceDate="2026-12-15"
        chart={chart}
      />,
    );
    const sheet = document.querySelector(".ophthalmic-chart");
    expect(sheet).toBeTruthy();
    expect(field("name")).toHaveTextContent("María López");
    expect(field("cedula")).toHaveTextContent("1234567");
    expect(field("visit-date")).toHaveTextContent("15/12/2026");
    expect(field("birth-date")).toHaveTextContent("14/03/1962");
    expect(field("address")).toHaveTextContent("Calle 1");
    expect(field("occupation")).toHaveTextContent("Comerciante");
    expect(field("phone-primary")).toHaveTextContent("70000000");
    expect(field("phone-secondary")).toHaveTextContent("71111111");
    expect(field("disability-cual")).toHaveTextContent("Visual");
    expect(field("allergies-cual")).toHaveTextContent("Penicilina");
    expect(field("glasses-cual")).toHaveTextContent("");
    expect(field("gender-F")).toHaveAttribute("data-checked", "true");
    expect(field("gender-M")).toHaveAttribute("data-checked", "false");
    expect(field("glasses-yes")).toHaveAttribute("data-checked", "true");
    expect(field("poor_vision_far")).toHaveAttribute("data-checked", "true");
    expect(field("pain")).toHaveAttribute("data-checked", "true");
    expect(field("blindness")).toHaveAttribute("data-checked", "false");
    expect(field("cataracts")).toHaveAttribute("data-checked", "true");
    expect(field("history-other")).toHaveAttribute("data-checked", "true");
    expect(sheet).toHaveTextContent("Migraña");
    expect(sheet?.textContent).not.toContain("482-193");
    expect(sheet?.querySelectorAll("[data-blank]").length).toBeGreaterThan(10);
    for (const blank of sheet?.querySelectorAll("[data-blank]") ?? []) {
      expect(blank.textContent?.trim()).toBe("");
    }
  });

  it("prints Sin cédula and leaves DATE blank when there is no day", () => {
    render(
      <OphthalmicChart
        patientName="Juan Pérez"
        cedula="Sin cédula"
        serviceDate=""
        chart={chart}
      />,
    );
    expect(field("cedula")).toHaveTextContent("Sin cédula");
    expect(field("visit-date")).toHaveTextContent("");
  });

  it("prints the provisional line without a code", () => {
    render(
      <OphthalmicChart
        patientName="María López"
        cedula="1234567"
        serviceDate="2026-12-15"
        chart={chart}
        provisional
      />,
    );
    expect(screen.getByText(COPY.provisionalLine)).toBeInTheDocument();
    expect(document.querySelector(".ophthalmic-chart")?.textContent).not.toContain("482-193");
  });
});

describe("patient file chart print", () => {
  beforeEach(() => {
    window.print = vi.fn();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("prints the ficha from the patient file and keeps Imprimir hoja", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/paciente/p1"]}>
        <Routes>
          <Route path="/admin/paciente/:id" element={<PatientFilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir ficha" }));
    expect(window.print).toHaveBeenCalledOnce();
    expect(document.body.dataset.print).toBe("ficha");
    expect(document.getElementById("mmi-print-page")?.textContent).toContain("216mm 330mm");
    fireEvent.click(screen.getByRole("button", { name: "Imprimir hoja" }));
    expect(window.print).toHaveBeenCalledTimes(2);
    expect(document.body.dataset.print).toBe("hoja");
  });
});

describe("printWithMode", () => {
  it("requests Oficio only for the ficha", () => {
    window.print = vi.fn();
    printWithMode("ficha");
    expect(document.body.dataset.print).toBe("ficha");
    expect(document.getElementById("mmi-print-page")?.textContent).toContain("216mm 330mm");
    printWithMode("hoja");
    expect(document.body.dataset.print).toBe("hoja");
    expect(document.getElementById("mmi-print-page")).toBeNull();
  });
});
