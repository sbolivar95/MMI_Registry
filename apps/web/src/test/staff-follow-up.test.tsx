import { COPY, todayInLaPaz } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PatientFilePage } from "../admin/PatientFilePage";
import { formatCivilDate } from "../lib/format";

function nextCivilDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + 1));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

const today = todayInLaPaz();
const later = nextCivilDate(today);
const laterStill = nextCivilDate(later);

const snapshot = {
  id: "snapshot",
  downloadedAt: "2026-12-21T13:40:00.000Z",
  deviceId: "device-id",
  localSequence: 1,
  profile: {
    id: "staff-1",
    email: "ana@hospital.example",
    display_name: "Ana",
    is_super_admin: false,
    permissions: ["patients.search", "patients.register", "patients.print"],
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
  chart: {
    birth_date: "1962-03-14",
    has_disability: false,
    disability_detail: "",
    address: "Calle 1",
    occupation: "Comerciante",
    has_glasses: false,
    gender: "F" as const,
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
  local: false,
  localKey: null,
};

const todayRegistration = {
  id: "r1",
  patient_id: "p1",
  service_day_id: "d1",
  status: "active" as const,
  ticket_number: 4,
  version: 1,
  source: "staff",
  visit_reason: "",
  attended_at: null as string | null,
  provisional_ref: null,
  local: false,
  localKey: null,
};

const laterRegistration = {
  ...todayRegistration,
  id: "r2",
  service_day_id: "d2",
};

const todayDay = {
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

const laterStillDay = {
  id: "d3",
  service_date: laterStill,
  capacity: 20,
  status: "open" as const,
  local: false,
  localKey: null,
};

const registrations = [todayRegistration];
const days = [todayDay, laterDay, laterStillDay];

const submitMutation = vi.hoisted(() => vi.fn(async () => ({ registration_id: "r2", service_date: later, version: 1 })));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: "staff-1", email: "ana@hospital.example" } } },
      }),
      signOut: vi.fn(),
    },
  },
}));

vi.mock("../lib/sync", () => ({
  replayQueue: vi.fn(async () => undefined),
  refreshSnapshot: vi.fn(async () => undefined),
  deviceFields: vi.fn(async () => ({
    idempotency_key: "8d8a5c3e-1b7a-4e2d-9c4a-6f0b1d2e3a4c",
    device_id: "device-id",
    client_timestamp: "2026-12-21T12:00:00.000Z",
  })),
  submitMutation,
}));

vi.mock("../lib/db", () => ({
  db: {
    meta: { get: vi.fn(async () => snapshot) },
    outbox: {
      where: () => ({
        anyOf: () => ({ count: async () => 0 }),
        equals: () => ({ count: async () => 0 }),
      }),
    },
    printOnce: { toArray: vi.fn(async () => []), delete: vi.fn() },
    patients: { get: vi.fn(async () => patient) },
    registrations: {
      where: () => ({
        equals: () => ({
          toArray: async () => registrations,
        }),
      }),
      toArray: async () => registrations,
    },
    days: {
      get: vi.fn(async (id: string) => days.find((day) => day.id === id)),
      toArray: async () => days,
    },
  },
}));

function renderFile() {
  return render(
    <MemoryRouter initialEntries={["/admin/paciente/p1"]}>
      <Routes>
        <Route path="/admin/paciente/:id" element={<PatientFilePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("staff follow-up", () => {
  beforeEach(() => {
    submitMutation.mockClear();
    registrations.splice(0, registrations.length, todayRegistration);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("lets staff book a later day without issuing a new code", async () => {
    renderFile();
    expect(await screen.findByRole("heading", { name: COPY.bookFollowUp })).toBeInTheDocument();
    expect(screen.getByText(COPY.followUpHint)).toBeInTheDocument();
    const select = screen.getByLabelText("Día de la siguiente visita");
    fireEvent.change(select, { target: { value: later } });
    fireEvent.change(screen.getByLabelText(COPY.visitReason), { target: { value: "Control postoperatorio" } });
    fireEvent.submit(select.closest("form")!);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "book_follow_up",
        expect.objectContaining({
          patient_id: "p1",
          service_date: later,
          visit_reason: "Control postoperatorio",
        }),
      );
    });
    expect(await screen.findByText(COPY.followUpSaved)).toBeInTheDocument();
    expect(screen.queryByText("482-193")).not.toBeInTheDocument();
    expect(screen.queryByText(COPY.provisionalLine)).not.toBeInTheDocument();
  });

  it("asks for a reason before booking the next visit", async () => {
    renderFile();
    const select = await screen.findByLabelText("Día de la siguiente visita");
    fireEvent.change(select, { target: { value: later } });
    fireEvent.submit(select.closest("form")!);
    expect(await screen.findAllByText(COPY.visitReasonRequired)).not.toHaveLength(0);
    expect(submitMutation).not.toHaveBeenCalled();
  });

  it("lets staff mark the current visit as attended", async () => {
    renderFile();
    fireEvent.click(await screen.findByRole("button", { name: COPY.markAttended }));
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "mark_attended",
        expect.objectContaining({
          registration_id: "r1",
          version: 1,
        }),
      );
    });
    expect(await screen.findByText(COPY.attendedSaved)).toBeInTheDocument();
  });

  it("lets staff change an upcoming day without the secret code", async () => {
    renderFile();
    expect(await screen.findByRole("heading", { name: COPY.changeDay })).toBeInTheDocument();
    const select = screen.getByLabelText("Nuevo día");
    fireEvent.change(select, { target: { value: later } });
    fireEvent.submit(select.closest("form")!);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "staff_change_registration_day",
        expect.objectContaining({
          registration_id: "r1",
          service_date: later,
          version: 1,
        }),
      );
    });
    expect(await screen.findByText(COPY.daySaved)).toBeInTheDocument();
  });

  it("asks staff to confirm before cancelling a cupo", async () => {
    renderFile();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar registro" }));
    const dialog = screen.getByRole("dialog", { name: "Cancelar registro" });
    const confirm = within(dialog).getByRole("button", { name: "Cancelar registro" });
    expect(confirm).toBeDisabled();
    expect(submitMutation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(COPY.confirmCancelCupo));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "cancel_registration",
        expect.objectContaining({
          registration_id: "r1",
          version: 1,
        }),
      );
    });
  });

  it("shows both cupos after a later day is already saved", async () => {
    registrations.splice(0, registrations.length, todayRegistration, {
      ...laterRegistration,
      visit_reason: "Control postoperatorio",
    });
    renderFile();
    expect(await screen.findAllByText(new RegExp(`${COPY.nextVisit}: ${formatCivilDate(later)}`))).not.toHaveLength(0);
    expect(await screen.findAllByText(`${COPY.visitReason}: Control postoperatorio`)).not.toHaveLength(0);
    expect(screen.queryByRole("heading", { name: COPY.bookFollowUp })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar la siguiente cita" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar la siguiente cita" }));
    const followUpCancel = screen.getByRole("dialog", { name: "Cancelar la siguiente cita" });
    expect(within(followUpCancel).getByRole("button", { name: "Cancelar la siguiente cita" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(screen.getByRole("button", { name: COPY.markAttended })).toBeInTheDocument();
    const select = screen.getByLabelText("Nuevo día");
    fireEvent.change(select, { target: { value: laterStill } });
    fireEvent.submit(select.closest("form")!);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "staff_change_registration_day",
        expect.objectContaining({
          registration_id: "r2",
          service_date: laterStill,
        }),
      );
    });
  });

  it("keeps mark attended, follow-up, and change day when the cupo is still in the future", async () => {
    registrations.splice(0, registrations.length, laterRegistration);
    renderFile();
    expect(await screen.findByRole("button", { name: COPY.markAttended })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: COPY.bookFollowUp })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: COPY.changeDay })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.markAttended }));
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "mark_attended",
        expect.objectContaining({
          registration_id: "r2",
          version: 1,
        }),
      );
    });
    submitMutation.mockClear();
    const followUpSelect = screen.getByLabelText("Día de la siguiente visita");
    fireEvent.change(followUpSelect, { target: { value: laterStill } });
    fireEvent.change(screen.getByLabelText(COPY.visitReason), { target: { value: "Control" } });
    fireEvent.submit(followUpSelect.closest("form")!);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "book_follow_up",
        expect.objectContaining({
          patient_id: "p1",
          service_date: laterStill,
          visit_reason: "Control",
        }),
      );
    });
  });
});
