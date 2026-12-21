import { COPY } from "@mmi/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LookupPage } from "../patient/LookupPage";
import { RegisterPage } from "../patient/RegisterPage";
import { RpcError } from "../lib/rpc";

const callRpc = vi.fn();

vi.mock("../lib/rpc", () => ({
  callRpc: (...args: unknown[]) => callRpc(...args),
  RpcError: class RpcError extends Error {
    code: string | null;
    constructor(message: string, _kind: string, code: string | null) {
      super(message);
      this.code = code;
    }
  },
}));

vi.mock("../lib/supabase", () => ({
  isConfigured: true,
}));

describe("return visit", () => {
  beforeEach(() => {
    callRpc.mockReset();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    window.scrollTo = () => undefined;
  });

  it("lets a returning cédula pick a new day without rewriting the chart", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_open_days") return [{ service_date: "2026-12-20", remaining: 4 }];
      if (name === "identify_patient") {
        return {
          status: "returning",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          identifier_complement: "",
          email: "",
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
            has_allergies: true,
            allergy_detail: "Penicilina",
            problem_poor_vision_far: true,
            problem_poor_vision_near: false,
            problem_blindness: false,
            problem_pain: false,
            history_eye_surgery: false,
            history_eye_injury: false,
            history_cataracts: false,
            history_glaucoma: false,
            history_diabetes: true,
            history_high_blood_pressure: false,
            history_other: "",
          },
        };
      }
      return {};
    });
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(COPY.returnChartHint)).toBeInTheDocument();
    expect(screen.getByText("Sí. Penicilina")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Dirección/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elegir este día" })).toBeInTheDocument();
  });

  it("does not list people when a name search is not exact", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_open_days") return [];
      if (name === "identify_patient_by_name") {
        throw new RpcError(COPY.identifyMiss, "attention", "ambiguous");
      }
      return {};
    });
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: COPY.noCedula }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, ya vine antes" }));
    fireEvent.change(screen.getByLabelText("Nombres"), { target: { value: "María" } });
    fireEvent.change(screen.getByLabelText("Primer apellido"), { target: { value: "López" } });
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), { target: { value: "1962-03-14" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(COPY.identifyMiss)).toBeInTheDocument();
    expect(screen.queryByText("70000000")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows an already-booked person the later day staff already saved", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_open_days") return [{ service_date: "2026-12-22", remaining: 4 }];
      if (name === "identify_patient") {
        return {
          status: "upcoming",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          identifier_complement: "",
          email: "",
          service_date: "2026-12-21",
          version: 1,
          registration_id: "reg-1",
          next_service_date: "2026-12-22",
          next_version: 1,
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
            has_allergies: true,
            allergy_detail: "Penicilina",
            problem_poor_vision_far: true,
            problem_poor_vision_near: false,
            problem_blindness: false,
            problem_pain: false,
            history_eye_surgery: false,
            history_eye_injury: false,
            history_cataracts: false,
            history_glaucoma: false,
            history_diabetes: true,
            history_high_blood_pressure: false,
            history_other: "",
          },
        };
      }
      return {};
    });
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(COPY.alreadyHasCupo)).toBeInTheDocument();
    expect(screen.getByText(/Siguiente cita: martes, 22 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Elegir este día" })).not.toBeInTheDocument();
  });

  it("points lookup at a new cupo when the visit has passed", async () => {
    callRpc.mockImplementation(async () => {
      throw new RpcError(COPY.visitPassed, "attention", "visit_passed");
    });
    render(
      <MemoryRouter>
        <LookupPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar mi registro" }));
    expect(await screen.findByText(COPY.visitPassed)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear un cupo nuevo" })).toHaveAttribute("href", "/registro");
  });
});
