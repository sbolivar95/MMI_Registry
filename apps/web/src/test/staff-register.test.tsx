import { COPY } from "@mmi/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffRegisterPage } from "../admin/StaffRegisterPage";

vi.mock("../admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  RequireKey: ({ children }: { children: ReactNode }) => children,
  useDeskData: () => undefined,
}));

vi.mock("../lib/db", () => ({
  db: {
    days: { toArray: async () => [{ id: "d1", service_date: "2026-12-20", capacity: 20, status: "open" }] },
    registrations: { toArray: async () => [] },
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
  submitMutation: vi.fn(),
}));

describe("staff register", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("lets staff register a person without a cédula", () => {
    render(
      <MemoryRouter>
        <StaffRegisterPage />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Cédula de identidad")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(COPY.staffNoCedula));
    expect(screen.queryByLabelText("Cédula de identidad")).not.toBeInTheDocument();
  });
});
