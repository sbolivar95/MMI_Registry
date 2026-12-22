import { COPY } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffRegisterPage } from "../admin/StaffRegisterPage";

const callRpc = vi.fn();
const submitMutation = vi.fn();

vi.mock("../admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  RequireKey: ({ children }: { children: ReactNode }) => children,
  useDeskData: () => 0,
}));

vi.mock("../lib/db", () => ({
  db: {
    meta: { get: async () => ({ downloadedAt: "2026-12-21T13:40:00.000Z" }) },
    days: { toArray: async () => [{ id: "d1", service_date: "2026-12-22", capacity: 20, status: "open" }] },
    registrations: { toArray: async () => [] },
    patients: { toArray: async () => [] },
  },
}));

vi.mock("../lib/rpc", () => ({
  callRpc: (name: string, args: Record<string, unknown>) => callRpc(name, args),
  RpcError: class RpcError extends Error {
    kind: string;
    code: string | null;
    constructor(message: string, kind = "attention", code: string | null = null) {
      super(message);
      this.kind = kind;
      this.code = code;
    }
  },
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      signOut: vi.fn(),
    },
  },
  isConfigured: true,
}));

vi.mock("../lib/sync", () => ({
  deviceFields: async () => ({
    idempotency_key: "8d8a5c3e-1b7a-4e2d-9c4a-6f0b1d2e3a4c",
    device_id: "11111111-1111-4111-8111-111111111111",
    client_timestamp: "2026-12-14T20:00:00.000Z",
  }),
  submitMutation: (name: string, args: Record<string, unknown>) => submitMutation(name, args),
  refreshSnapshot: vi.fn(async () => undefined),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <StaffRegisterPage />
    </MemoryRouter>,
  );
}

function openSearch() {
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: COPY.staffCameBeforeYes }));
}

describe("staff register", () => {
  beforeEach(() => {
    callRpc.mockReset();
    submitMutation.mockReset();
    callRpc.mockImplementation(async (name: string) => {
      if (name === "identify_patient") return { status: "unknown" };
      if (name === "list_patients") return [];
      return {};
    });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("asks whether the person already came before any search", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Registrar paciente" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: COPY.staffCameBefore })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.staffCameBeforeYes })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.staffCameBeforeNo })).toBeInTheDocument();
    expect(screen.queryByLabelText("Cédula o nombre")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Datos personales" })).not.toBeInTheDocument();
  });

  it("lets staff register a first visit, including a person without a cédula", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: COPY.staffCameBeforeNo }));
    expect(await screen.findByRole("heading", { name: "Datos personales" })).toBeInTheDocument();
    expect(screen.getByLabelText("Cédula de identidad")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(COPY.staffNoCedula));
    expect(screen.queryByLabelText("Cédula de identidad")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Día de visita (opcional)" })).toBeInTheDocument();
    expect(screen.getByText(COPY.noDayYet)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.openDays })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: COPY.noDayYet })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar cédula" })).not.toBeInTheDocument();
  });

  it("searches the table with one cédula or name field", () => {
    openSearch();
    expect(screen.getByRole("heading", { name: COPY.staffPatientList })).toBeInTheDocument();
    expect(screen.getByLabelText("Cédula o nombre")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha de nacimiento")).not.toBeInTheDocument();
  });

  it("stays on search when nothing matches", async () => {
    openSearch();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "1234567" } });
    expect(await screen.findByText(COPY.staffPatientMiss)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Datos personales" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
  });

  it("lists stored patients so staff can pick one", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_patients") {
        return [
          {
            id: "p1",
            given_names: "María",
            first_surname: "López",
            second_surname: null,
            identifier_type: "cedula",
            identifier_value: "1234567",
            identifier_complement: "",
            birth_date: "1962-03-14",
            service_date: "2026-12-22",
          },
        ];
      }
      if (name === "identify_patient") {
        return {
          status: "upcoming",
          patient_id: "p1",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          service_date: "2026-12-22",
        };
      }
      return {};
    });
    openSearch();
    expect(await screen.findByRole("heading", { name: COPY.staffPatientList })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "María López" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elegir" }));
    expect(await screen.findByText(COPY.alreadyHasCupo)).toBeInTheDocument();
  });

  it("opens the file when the person already has a cupo", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_patients") {
        return [
          {
            id: "p1",
            given_names: "María",
            first_surname: "López",
            second_surname: null,
            identifier_type: "cedula",
            identifier_value: "1234567",
            identifier_complement: "",
            birth_date: "1962-03-14",
            service_date: "2026-12-22",
          },
        ];
      }
      if (name === "identify_patient") {
        return {
          status: "upcoming",
          patient_id: "p1",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          service_date: "2026-12-22",
        };
      }
      return {};
    });
    openSearch();
    fireEvent.click(await screen.findByRole("button", { name: "Elegir" }));
    expect(await screen.findByText(COPY.alreadyHasCupo)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir el expediente" })).toHaveAttribute("href", "/admin/paciente/p1");
    expect(screen.queryByRole("heading", { name: "Datos personales" })).not.toBeInTheDocument();
  });

  it("prefills the chart and uses the day list for a return visit", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_patients") {
        return [
          {
            id: "p1",
            given_names: "María",
            first_surname: "López",
            second_surname: null,
            identifier_type: "cedula",
            identifier_value: "1234567",
            identifier_complement: "",
            birth_date: "1962-03-14",
            service_date: null,
          },
        ];
      }
      if (name === "identify_patient") {
        return {
          status: "returning",
          patient_id: "p1",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          identifier_complement: "",
          chart: {
            birth_date: "1962-03-14",
            has_disability: false,
            disability_detail: "",
            address: "Calle 1",
            occupation: "Comerciante",
            has_glasses: true,
            gender: "F",
            phone_primary: "70000000",
            phone_secondary: "",
            has_allergies: false,
            allergy_detail: "",
            problem_poor_vision_far: true,
            problem_poor_vision_near: false,
            problem_blindness: false,
            problem_pain: false,
            history_eye_surgery: false,
            history_eye_injury: false,
            history_cataracts: false,
            history_glaucoma: false,
            history_diabetes: false,
            history_high_blood_pressure: false,
            history_other: "",
          },
        };
      }
      return {};
    });
    openSearch();
    fireEvent.click(await screen.findByRole("button", { name: "Elegir" }));
    expect(await screen.findByDisplayValue("María")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Calle 1")).toBeInTheDocument();
    expect(screen.getByText(COPY.returnChartHint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.openDays }));
    const day = await screen.findByRole("radio", { name: /22 de diciembre/ });
    fireEvent.click(day);
    fireEvent.click(screen.getByRole("button", { name: "Guardar registro" }));
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "register_patient",
        expect.objectContaining({
          identifier_value: "1234567",
          given_names: "María",
          service_date: "2026-12-22",
        }),
      );
    });
  });

  it("opens the day list in a dialog, not a dropdown", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: COPY.staffCameBeforeNo }));
    const group = await screen.findByRole("group", { name: "Día de visita (opcional)" });
    expect(within(group).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(group).queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole("button", { name: COPY.openDays }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getAllByRole("radio").length).toBeGreaterThan(0);
  });
});
