import { addCivilDays, can, COPY, eventMarkedCount, freshnessLabel, snapshotMiss, todayInLaPaz } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminHome } from "../admin/AdminHome";
import { DaysPage } from "../admin/DaysPage";
import { formatCivilDate, formatSnapshotTime } from "../lib/format";
import { callRpc } from "../lib/rpc";
import { refreshSnapshot } from "../lib/sync";
import { PAGE_SIZE } from "../ui/TablePager";

const today = todayInLaPaz();
const later = addCivilDays(today, 1);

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
  ticket_number: null as number | null,
  version: 1,
  source: "staff",
  visit_reason: "",
  attended_at: null as string | null,
  list_letter: undefined as string | undefined,
  list_number: undefined as number | undefined,
  provisional_ref: "ABCD-1",
  local: true,
  localKey: "k1",
};

const day = {
  id: "d1",
  service_date: today,
  capacity: 20,
  status: "open" as const,
  local: false,
  localKey: null,
};

const laterDay = {
  id: "d2",
  service_date: later,
  capacity: 20,
  status: "open" as const,
  local: false,
  localKey: null,
};

const laterRegistration = {
  ...registration,
  id: "r2",
  service_day_id: "d2",
  ticket_number: 5,
  local: false,
  localKey: "k2",
  visit_reason: "Cirugía",
};

const registrations = [registration];
const days = [day];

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

vi.mock("../lib/rpc", () => ({
  callRpc: vi.fn(async () => {
    throw new Error("no list");
  }),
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
    registrations: { toArray: async () => registrations },
    days: { toArray: async () => days },
    events: { toArray: async () => [] },
    delete: vi.fn(),
  },
}));

describe("staff desk", () => {
  beforeEach(() => {
    localStorage.removeItem("mmi-sidebar-collapsed");
    vi.mocked(refreshSnapshot).mockClear();
    vi.mocked(callRpc).mockReset();
    vi.mocked(callRpc).mockRejectedValue(new Error("no list"));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    snapshot.profile.is_super_admin = false;
    snapshot.profile.permissions = ["patients.search"];
    registration.attended_at = null;
    registration.visit_reason = "";
    registration.ticket_number = null;
    registration.local = true;
    registrations.splice(0, registrations.length, registration);
    days.splice(0, days.length, day);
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
    expect(screen.getByRole("link", { name: /Pendientes/ })).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Pendientes/ })).getByText("3")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: COPY.staffPatientList })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más filtros" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha de nacimiento")).not.toBeInTheDocument();
    expect(await screen.findByText("María López")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "1234567" } });
    expect(screen.getByText("María López")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "López" } });
    expect(screen.getByText("María López")).toBeInTheDocument();
    expect(screen.getByText("provisional")).toBeInTheDocument();
  });

  it("finds a registered patient by list code", async () => {
    registration.list_letter = "A";
    registration.list_number = 4;
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findByText("María López")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "A-004" } });
    expect(screen.getByText("María López")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cédula o nombre"), { target: { value: "B-001" } });
    expect(screen.queryByText("María López")).not.toBeInTheDocument();
    registration.list_letter = undefined;
    registration.list_number = undefined;
  });

  it("keeps a follow-up on the same search row", async () => {
    registration.ticket_number = 4;
    registration.local = false;
    registration.attended_at = "2026-12-22T14:00:00.000Z";
    registrations.splice(0, registrations.length, registration, laterRegistration);
    days.splice(0, days.length, day, laterDay);
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findAllByText("María López")).toHaveLength(1);
    const row = screen.getByText("María López").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).queryByText(formatCivilDate(today))).not.toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(formatCivilDate(later))).toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText(COPY.attended)).not.toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(`${COPY.visitReason}: Cirugía`)).toBeInTheDocument();
    expect(within(row as HTMLElement).getAllByRole("link", { name: "Abrir" })).toHaveLength(1);
    registration.ticket_number = null;
    registration.local = true;
    registration.attended_at = null;
  });

  it("hides an attended cupo when there is nothing left to attend", async () => {
    registration.ticket_number = 4;
    registration.local = false;
    registration.attended_at = "2026-12-22T14:00:00.000Z";
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByLabelText("Cédula o nombre"), { target: { value: "1234567" } });
    const row = (await screen.findByText("María López")).closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("Sin cupo actual")).toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText(COPY.attended)).not.toBeInTheDocument();
    registration.ticket_number = null;
    registration.local = true;
    registration.attended_at = null;
  });

  it("shows the reason on the next visit they still have to attend", async () => {
    registration.ticket_number = 4;
    registration.local = false;
    registration.visit_reason = "Control postoperatorio";
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByLabelText("Cédula o nombre"), { target: { value: "1234567" } });
    expect(await screen.findByText(`${COPY.visitReason}: Control postoperatorio`)).toBeInTheDocument();
    expect(screen.queryByText(COPY.attended)).not.toBeInTheDocument();
    registration.ticket_number = null;
    registration.local = true;
    registration.visit_reason = "";
  });

  it("lists stored patients from the server even without an upcoming cupo", async () => {
    vi.mocked(callRpc).mockResolvedValue([
      {
        id: "p2",
        given_names: "Luis",
        first_surname: "Paz",
        second_surname: null,
        identifier_type: "cedula",
        identifier_value: "9988776",
        identifier_complement: "",
        birth_date: "1980-01-01",
        service_date: null,
      },
    ]);
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Luis Paz")).toBeInTheDocument();
    expect(screen.getByText("Sin cupo actual")).toBeInTheDocument();
    const row = screen.getByText("Luis Paz").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByRole("link", { name: "Abrir" })).toHaveAttribute(
      "href",
      "/admin/paciente/p2",
    );
  });

  it("pages the patient table", async () => {
    const listed = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
      id: `extra-${index}`,
      given_names: "Ana",
      first_surname: `Zeta${String(index).padStart(2, "0")}`,
      second_surname: null,
      identifier_type: "cedula",
      identifier_value: `80000${index}`,
      identifier_complement: "",
      birth_date: null,
      service_date: null,
    }));
    vi.mocked(callRpc).mockResolvedValue(listed);
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Ana Zeta00")).toBeInTheDocument();
    expect(screen.queryByText(`Ana Zeta${String(PAGE_SIZE).padStart(2, "0")}`)).not.toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("Página 2 de 2")).toBeInTheDocument();
    expect(screen.getByText(`Ana Zeta${String(PAGE_SIZE).padStart(2, "0")}`)).toBeInTheDocument();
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

  it("asks before discarding the queue on Salir", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminHome />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Salir" }));
    const dialog = await screen.findByRole("dialog", { name: "Salir" });
    const confirm = within(dialog).getByRole("button", { name: "Salir" });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByLabelText(COPY.confirmDiscardQueue));
    expect(confirm).toBeEnabled();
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
    expect(screen.getByRole("link", { name: /Pendientes/ })).toBeInTheDocument();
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
    expect(await screen.findByRole("link", { name: COPY.eventsNav })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Permisos" })).toBeInTheDocument();
  });

  it("lets a super admin create an event without stored keys", async () => {
    snapshot.profile.is_super_admin = true;
    snapshot.profile.permissions = [];
    render(
      <MemoryRouter initialEntries={["/admin/eventos"]}>
        <DaysPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("button", { name: COPY.createEvent })).toBeInTheDocument();
    expect(screen.getByLabelText(COPY.eventStart)).toHaveAttribute("min", today);
    expect(screen.getByText(COPY.eventHint)).toBeInTheDocument();
    expect(screen.queryByText("Días de atención")).not.toBeInTheDocument();
    expect(screen.getByText(COPY.eventPickRange)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(COPY.eventStart), { target: { value: today } });
    fireEvent.change(screen.getByLabelText(COPY.eventEnd), { target: { value: later } });
    expect(screen.getByLabelText(formatCivilDate(today))).toBeInTheDocument();
    expect(screen.getByLabelText(formatCivilDate(later))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.eventMarkAll })).toBeInTheDocument();
    for (const weekday of COPY.eventWeekdaysShort) {
      expect(screen.getAllByText(weekday).length).toBeGreaterThan(0);
    }
    expect(screen.getByText(eventMarkedCount(0, 2))).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(formatCivilDate(today)));
    expect(screen.getByLabelText(formatCivilDate(today))).toBeChecked();
    expect(screen.getByLabelText(formatCivilDate(later))).not.toBeChecked();
    expect(screen.getByLabelText(formatCivilDate(later))).toHaveAccessibleName(formatCivilDate(later));
    expect(screen.getByText(eventMarkedCount(1, 2))).toBeInTheDocument();
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("blocks Días on a direct URL without the keys", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/eventos"]}>
        <DaysPage />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: COPY.forbidden })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.createEvent })).not.toBeInTheDocument();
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
    expect(screen.queryByRole("link", { name: COPY.eventsNav })).not.toBeInTheDocument();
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
