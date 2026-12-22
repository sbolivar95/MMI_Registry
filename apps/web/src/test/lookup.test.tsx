import { storedIntake } from "@mmi/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeDayPage } from "../patient/ChangeDayPage";
import { LookupPage } from "../patient/LookupPage";
import { RegistrationPage } from "../patient/RegistrationPage";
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

const view = {
  given_names: "María",
  first_surname: "López",
  second_surname: "",
  identifier_value: "1234567",
  identifier_complement: "",
  email: "",
  service_date: "2026-12-15",
  version: 1,
  registration_id: "reg-1",
  chart: storedIntake({
    birth_date: "1962-03-14",
    has_disability: false,
    address: "Calle 1",
    occupation: "Comerciante",
    has_glasses: true,
    gender: "F",
    phone_primary: "70000000",
    has_allergies: true,
    allergy_detail: "Penicilina",
    main_problems: ["poor_vision_far"],
    history: ["diabetes"],
  }),
};

function renderFlow() {
  return render(
    <MemoryRouter initialEntries={["/consultar"]}>
      <Routes>
        <Route path="/consultar" element={<LookupPage />} />
        <Route path="/mi-registro" element={<RegistrationPage />} />
        <Route path="/cambiar" element={<ChangeDayPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("patient lookup", () => {
  beforeEach(() => {
    callRpc.mockReset();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    window.print = vi.fn();
  });

  it("opens the registration from the cédula, prints without the code, and asks for the code before changing the day", async () => {
    callRpc.mockImplementation(async (name: string, args: { secret_code?: string }) => {
      if (name === "list_open_days") return [];
      if (name === "lookup_registration" && args.secret_code !== "482193") {
        throw new RpcError("No encontramos un registro con esos datos.", "attention", "not_found");
      }
      return view;
    });

    renderFlow();
    expect(screen.queryByLabelText(/^Código secreto/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar mi registro" }));

    expect(await screen.findByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.getByText("Cédula: 1234567")).toBeInTheDocument();
    expect(screen.getByText("Lentes")).toBeInTheDocument();
    expect(screen.queryByText(/Número/)).not.toBeInTheDocument();
    expect(callRpc).toHaveBeenCalledWith("find_registration", {
      identifier_value: "1234567",
      identifier_complement: "",
    });

    fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
    await waitFor(() => expect(window.print).toHaveBeenCalledOnce());
    expect(callRpc).not.toHaveBeenCalledWith("lookup_registration", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "Cambiar el día" }));
    expect((await screen.findAllByText("Escriba el código de la foto.")).length).toBeGreaterThan(1);
    expect(screen.queryByRole("heading", { name: "Cambie su día" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Código secreto/), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar el día" }));
    expect(await screen.findByText("Revise el código de la foto.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cambie su día" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Código secreto/), { target: { value: "482193" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar el día" }));
    expect(await screen.findByRole("heading", { name: "Cambie su día" })).toBeInTheDocument();
  });

  it("shows the later cupo and moves that day", async () => {
    const withNext = {
      ...view,
      next_service_date: "2026-12-22",
      next_registration_id: "reg-2",
      next_version: 3,
      next_visit_reason: "Control postoperatorio",
    };
    callRpc.mockImplementation(async (name: string, args: { secret_code?: string; version?: number }) => {
      if (name === "list_open_days") return [{ service_date: "2026-12-23", remaining: 4 }];
      if (name === "find_registration") return withNext;
      if (name === "lookup_registration" && args.secret_code === "482193") return withNext;
      if (name === "change_registration_day") {
        expect(args.version).toBe(3);
        return { service_date: "2026-12-23", ticket_number: 2, version: 4 };
      }
      throw new RpcError("No encontramos un registro con esos datos.", "attention", "not_found");
    });

    renderFlow();
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar mi registro" }));
    expect(await screen.findByText(/Siguiente cita: martes, 22 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText("Motivo: Control postoperatorio")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Código secreto/), { target: { value: "482193" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar el día" }));
    expect(await screen.findByRole("heading", { name: "Cambie su día" })).toBeInTheDocument();
    expect(screen.getByText(/Día actual: martes, 22 de diciembre de 2026/)).toBeInTheDocument();
  });

  it("opens a stored registration that has no day yet", async () => {
    callRpc.mockImplementation(async (name: string) => {
      if (name === "find_registration") {
        return { ...view, service_date: null, registration_id: null, version: null };
      }
      return {};
    });
    renderFlow();
    fireEvent.change(screen.getByLabelText("Cédula de identidad"), { target: { value: "1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar mi registro" }));
    expect(await screen.findByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.getByText("Sin cupo actual.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Elegir un día" })).toHaveAttribute("href", "/registro");
    expect(screen.queryByRole("button", { name: "Cambiar el día" })).not.toBeInTheDocument();
  });
});
