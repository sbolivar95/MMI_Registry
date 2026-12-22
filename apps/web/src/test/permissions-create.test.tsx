import { COPY } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionsPage } from "../admin/PermissionsPage";

const callRpc = vi.fn();
const getSession = vi.fn();

vi.mock("../admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ForbiddenNotice: () => <p>forbidden</p>,
  useStaff: () => ({
    profile: {
      id: "admin-1",
      email: "admin@hospital.example",
      display_name: "Admin",
      is_super_admin: true,
      permissions: [],
    },
  }),
}));

vi.mock("../lib/rpc", () => ({
  callRpc: (...args: unknown[]) => callRpc(...args),
  RpcError: class RpcError extends Error {},
}));

vi.mock("../lib/supabase", () => ({
  requireClient: () => ({
    auth: { getSession },
  }),
}));

describe("permissions create staff", () => {
  beforeEach(() => {
    callRpc.mockReset();
    getSession.mockReset();
    callRpc.mockResolvedValue([
      {
        id: "admin-1",
        email: "admin@hospital.example",
        display_name: "Admin",
        is_super_admin: true,
        disabled_at: null,
        permissions: [],
      },
      {
        id: "staff-2",
        email: "staff@hospital.example",
        display_name: "Daniela Saavedra",
        is_super_admin: false,
        disabled_at: null,
        permissions: ["patients.search", "patients.print"],
      },
    ]);
    getSession.mockResolvedValue({ data: { session: { access_token: "token" } } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: "staff-2" }),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("clears the form after the function accepts the new staff user", async () => {
    render(
      <MemoryRouter>
        <PermissionsPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Daniela Saavedra" } });
    fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "staff@hospital.example" } });
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "password1" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear usuario" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Nombre")).toHaveValue("");
      expect(screen.getByLabelText("Correo")).toHaveValue("");
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it("opens a permissions dialog with checkboxes for an ordinary staff user", async () => {
    render(
      <MemoryRouter>
        <PermissionsPage />
      </MemoryRouter>,
    );

    await screen.findByText("Daniela Saavedra");
    fireEvent.click(screen.getAllByRole("button", { name: "Permisos" })[0]);

    expect(screen.getByRole("dialog", { name: "Permisos de Daniela Saavedra" })).toBeTruthy();
    expect(screen.getByLabelText("Buscar pacientes")).toBeChecked();
    expect(screen.getByLabelText("Imprimir la hoja")).toBeChecked();
    expect(screen.getByLabelText("Crear eventos y días")).not.toBeChecked();
  });

  it("opens disable, delete, and password dialogs from the staff card", async () => {
    render(
      <MemoryRouter>
        <PermissionsPage />
      </MemoryRouter>,
    );

    await screen.findByText("Daniela Saavedra");
    fireEvent.click(screen.getByRole("button", { name: "Deshabilitar" }));
    const disableDialog = screen.getByRole("dialog", { name: "Deshabilitar a Daniela Saavedra" });
    expect(within(disableDialog).getByRole("button", { name: "Deshabilitar" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(COPY.confirmDisableAccount));
    expect(within(disableDialog).getByRole("button", { name: "Deshabilitar" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));

    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    const deleteDialog = screen.getByRole("dialog", { name: "Eliminar a Daniela Saavedra" });
    expect(within(deleteDialog).getByRole("button", { name: "Eliminar" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(COPY.confirmDeleteAccount));
    expect(within(deleteDialog).getByRole("button", { name: "Eliminar" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Contraseña" })[1]);
    expect(screen.getByRole("dialog", { name: "Contraseña de Daniela Saavedra" })).toBeTruthy();
    expect(screen.getByLabelText("Nueva contraseña")).toBeTruthy();
  });
});
