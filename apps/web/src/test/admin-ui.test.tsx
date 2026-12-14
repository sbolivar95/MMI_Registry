import { freshnessLabel, snapshotMiss } from "@mmi/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminHome } from "../admin/AdminHome";
import { formatSnapshotTime } from "../lib/format";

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
    permissions: [],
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
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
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
});
