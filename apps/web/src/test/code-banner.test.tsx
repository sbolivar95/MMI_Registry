import { COPY } from "@mmi/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AdminShell } from "../admin/AdminShell";
import type { PrintOnce } from "../lib/db";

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
    permissions: ["patients.search"],
  },
};

const stored: PrintOnce[] = [
  {
    idempotencyKey: "k1",
    secretCode: "798294",
    ticketNumber: null,
    patientName: "",
    serviceDate: "",
    cedula: "",
  },
];

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "staff-1", email: "ana@hospital.example" } } } }),
      signOut: vi.fn(),
    },
  },
}));

vi.mock("../lib/sync", () => ({
  replayQueue: vi.fn(async () => undefined),
  refreshSnapshot: vi.fn(async () => undefined),
}));

vi.mock("../lib/db", () => ({
  db: {
    meta: { get: vi.fn(async () => snapshot) },
    outbox: {
      where: () => ({
        anyOf: () => ({ count: async () => 0 }),
        equals: () => ({ count: async () => 0 }),
      }),
      count: vi.fn(async () => 0),
    },
    printOnce: {
      toArray: vi.fn(async () => stored.map((row) => ({ ...row }))),
      put: vi.fn(async (row: PrintOnce) => {
        const index = stored.findIndex((item) => item.idempotencyKey === row.idempotencyKey);
        if (index >= 0) stored[index] = row;
        else stored.push(row);
      }),
      delete: vi.fn(async (key: string) => {
        const index = stored.findIndex((item) => item.idempotencyKey === key);
        if (index >= 0) stored.splice(index, 1);
      }),
    },
    delete: vi.fn(),
  },
}));

describe("secret code banner", () => {
  it("keeps a generated code on this page only and drops it on the next page", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/paciente/p1"]}>
        <Routes>
          <Route
            path="/admin/paciente/:id"
            element={
              <AdminShell>
                <p>Ficha</p>
              </AdminShell>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminShell>
                <p>Buscar</p>
              </AdminShell>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("798-294")).toBeInTheDocument();
    expect(screen.getByText(COPY.staffNewCode)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enviar por WhatsApp" })).toBeInTheDocument();
    expect(screen.queryByText(COPY.takePhoto)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Imprimir ahora" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Buscar" }));

    await waitFor(() => {
      expect(screen.queryByText("798-294")).not.toBeInTheDocument();
    });
    expect(screen.queryByText(COPY.takePhoto)).not.toBeInTheDocument();
  });
});
