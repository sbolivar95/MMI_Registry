import { can, COPY, freshnessLabel, snapshotMiss } from "@mmi/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminHome } from "../admin/AdminHome";
import { DaysPage } from "../admin/DaysPage";
import { formatSnapshotTime } from "../lib/format";
import { refreshSnapshot } from "../lib/sync";

const downloadedAt = "2026-12-11T13:40:00.000Z";

const snapshot = {
  id: "snapshot",
  downloadedAt,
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

const patient = {
  id: "p1",
  given_names: "María",
  first_surname: "López",
  second_surname: null,
  identifier_value: "1234567",
  identifier_complement: "",
  email: null,
  local: false,
  localKey: null,
};

const registration = {
  id: "r1",
  patient_id: "p1",
  service_day_id: "d1",
  status: "active" as const,
  ticket_number: null,
  version: 1,
  source: "staff",
  provisional_ref: "ABCD-1",
  local: true,
  localKey: "k1",
};

const day = {
  id: "d1",
  service_date: "2026-12-15",
  capacity: 20,
  status: "open" as const,
  local: false,
  localKey: null,
};

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "staff-1" } } } }),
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
        anyOf: () => ({ count: async () => 2 }),
        equals: () => ({ count: async () => 1 }),
      }),
      count: vi.fn(async () => 3),
    },
    printOnce: { toArray: vi.fn(async () => []), delete: vi.fn() },
    patients: { toArray: vi.fn(async () => [patient]) },
    registrations: { toArray: vi.fn(async () => [registration]) },
    days: { toArray: vi.fn(async () => [day]) },
    delete: vi.fn(),
  },
}));

describe("staff desk", () => {
  beforeEach(() => {
    localStorage.removeItem("mmi-sidebar-collapsed");
    vi.mocked(refreshSnapshot).mockClear();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    snapshot.profile.is_super_admin = false;
    snapshot.profile.permissions = ["patients.search"];
  });

  it("shows snapshot time, queue count, and a provisional search hit", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    const when = formatSnapshotTime(downloadedAt);
    await waitFor(() => {
      expect(screen.getByText(freshnessLabel(when))).toBeInTheDocument();
    });
    expect(screen.getByText("3 en espera")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "1234567" } });
    await waitFor(() => {
      expect(screen.getByText("María López")).toBeInTheDocument();
    });
    expect(screen.getByText("provisional")).toBeInTheDocument();
  });

  it("shows the staff name and Salir", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salir" })).toBeInTheDocument();
    expect(screen.queryByText("ana@hospital.example")).not.toBeInTheDocument();
  });

  it("downloads a fresh snapshot from Actualizar", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(refreshSnapshot).toHaveBeenCalledTimes(1));
  });

  it("leaves the copy in place when Actualizar has no connection", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Actualizar" }));
    expect(await screen.findByText(COPY.snapshotRefreshOffline)).toBeInTheDocument();
    expect(refreshSnapshot).not.toHaveBeenCalled();
  });

  it("shrinks the sidebar to icons and keeps each section name", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Contraer menú" }));
    expect(document.querySelector(".admin-shell")).toHaveClass("is-collapsed");
    expect(screen.getByRole("link", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ampliar menú" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actualizar" })).toBeInTheDocument();
  });

  it("uses the offline miss sentence when the snapshot has no match", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Cédula o nombre")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "999" } });
    const when = formatSnapshotTime(downloadedAt);
    await waitFor(() => {
      expect(screen.getByText(snapshotMiss(when))).toBeInTheDocument();
    });
  });

  it("lets a super admin with no permission rows open Días", async () => {
    snapshot.profile.is_super_admin = true;
    snapshot.profile.permissions = [];
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "Días" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Permisos" })).toBeInTheDocument();
  });

  it("lets a super admin open a day without stored keys", async () => {
    snapshot.profile.is_super_admin = true;
    snapshot.profile.permissions = [];
    render(
      <MemoryRouter initialEntries={["/admin/dias"]}>
        <DaysPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("button", { name: "Abrir día" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Guardar cupo" })).toBeInTheDocument();
  });

  it("blocks Días on a direct URL without the keys", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/dias"]}>
        <DaysPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: COPY.forbidden })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir día" })).not.toBeInTheDocument();
  });

  it("hides Días when ordinary staff lack days.manage", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Buscar" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: "Días" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Registrar" })).not.toBeInTheDocument();
  });

  it("treats an enabled super admin as having every key", () => {
    expect(can({ is_super_admin: true, permissions: [] }, "days.manage")).toBe(true);
    expect(can({ is_super_admin: true, permissions: [] }, "capacity.manage")).toBe(true);
    expect(can({ is_super_admin: false, permissions: [] }, "days.manage")).toBe(false);
    expect(can({ is_super_admin: false, permissions: ["days.manage"] }, "days.manage")).toBe(true);
    expect(can(null, "patients.search")).toBe(false);
    expect(COPY.forbidden).toBe("No tiene permiso para esta acción.");
  });
});
