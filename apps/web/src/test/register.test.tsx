import { COPY } from "@mmi/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterPage } from "../patient/RegisterPage";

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

function choose(legend: string, option: string) {
  within(screen.getByRole("group", { name: legend })).getByRole("radio", { name: option }).click();
}

function labeled(name: RegExp) {
  return screen.getByLabelText(name);
}

function fillPersonal() {
  fireEvent.change(labeled(/^Nombres/), { target: { value: "María" } });
  fireEvent.change(labeled(/^Primer apellido/), { target: { value: "López" } });
  fireEvent.change(labeled(/Fecha de nacimiento/), { target: { value: "1962-03-14" } });
  choose("Género", "Femenino");
  choose("¿Presenta alguna discapacidad?", "No");
  fireEvent.change(labeled(/^Dirección/), { target: { value: "Calle 1" } });
  fireEvent.change(labeled(/^Ocupación/), { target: { value: "Comerciante" } });
  choose("¿Tiene lentes?", "Sí");
  fireEvent.change(labeled(/^Celular/), { target: { value: "70000000" } });
  choose("¿Tiene alergias?", "No");
}

async function openNewForm() {
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  expect(await screen.findByRole("heading", { name: "Datos personales" })).toBeInTheDocument();
}

describe("patient register", () => {
  beforeEach(() => {
    callRpc.mockReset();
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_open_days") return [];
      if (name === "identify_patient") return { status: "unknown" };
      return {};
    });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    window.scrollTo = () => undefined;
  });

  it("asks for the cédula before the form", async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Cédula de identidad")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.noCedula })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Datos personales" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findAllByText("Escriba su cédula de identidad.")).toHaveLength(2);
  });

  it("asks for personal data first and medical questions at the bottom", async () => {
    await openNewForm();
    const personal = screen.getByRole("heading", { name: "Datos personales" });
    const medical = screen.getByRole("heading", { name: "Datos médicos" });
    expect(personal.compareDocumentPosition(medical) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/agudeza|informe quirúrgico|IOP/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Cédula de identidad")).toHaveAttribute("readonly");

    fireEvent.click(screen.getByRole("button", { name: "Guardar registro" }));
    expect(screen.getAllByText("Escriba los nombres.").length).toBeGreaterThan(1);
    expect(screen.getByText("Revise estos datos:")).toBeInTheDocument();
    expect(screen.getAllByText("Indique si presenta alguna discapacidad.").length).toBeGreaterThan(1);
    expect(screen.queryByText("Elija un día con lugares.")).not.toBeInTheDocument();
    expect(screen.getByText(COPY.noDayYet)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.openDays })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: COPY.noDayYet })).not.toBeInTheDocument();

    fillPersonal();
    expect(screen.getByText(/Edad: \d+ años/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar registro" }));
    expect(screen.getAllByText("Marque al menos un problema principal.").length).toBeGreaterThan(1);

    screen.getByRole("checkbox", { name: "Otro" }).click();
    fireEvent.click(screen.getByRole("button", { name: "Guardar registro" }));
    expect(screen.getAllByText("Escriba el otro antecedente.").length).toBeGreaterThan(1);
  });

  it("opens the saved cupo when the cédula already has a day", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "list_open_days") return [];
      if (name === "identify_patient") {
        return {
          status: "upcoming",
          given_names: "María",
          first_surname: "López",
          identifier_value: "1234567",
          identifier_complement: "",
          service_date: "2026-12-20",
          version: 1,
          registration_id: "reg-1",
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
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(COPY.alreadyHasCupo)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Elegir este día" })).not.toBeInTheDocument();
  });
});
