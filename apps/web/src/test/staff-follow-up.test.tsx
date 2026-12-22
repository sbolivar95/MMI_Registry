import { COPY, addCivilDays, snapshotMiss, todayInLaPaz } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PatientFilePage } from "../admin/PatientFilePage";
import { db } from "../lib/db";
import { formatCivilDate, formatSnapshotTime } from "../lib/format";
import { refreshSnapshot } from "../lib/sync";

const today = todayInLaPaz();
const later = addCivilDays(today, 1);
const laterStill = addCivilDays(today, 2);
const far = addCivilDays(today, 40);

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
    vi.mocked(refreshSnapshot).mockClear();
    vi.mocked(db.patients.get).mockResolvedValue(patient);
    registrations.splice(0, registrations.length, todayRegistration);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("lets staff book a later day without issuing a new code", async () => {
    renderFile();
    expect(await screen.findByRole("heading", { name: COPY.bookFollowUp })).toBeInTheDocument();
    expect(screen.getByText(COPY.followUpHint)).toBeInTheDocument();
    const date = screen.getByLabelText("Día de la siguiente visita");
    expect(date).toHaveAttribute("min", later);
    fireEvent.change(date, { target: { value: far } });
    fireEvent.change(screen.getByLabelText(COPY.visitReason), { target: { value: "Control postoperatorio" } });
    fireEvent.submit(date.closest("form")!);
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "book_follow_up",
        expect.objectContaining({
          patient_id: "p1",
          service_date: far,
          visit_reason: "Control postoperatorio",
        }),
      );
    });
    expect(await screen.findByText(COPY.followUpSaved)).toBeInTheDocument();
    expect(screen.queryByText("482-193")).not.toBeInTheDocument();
    expect(screen.queryByText(COPY.provisionalLine)).not.toBeInTheDocument();
  });

  it("does not book a follow-up on a day that already passed", async () => {
    renderFile();
    const date = await screen.findByLabelText("Día de la siguiente visita");
    fireEvent.change(date, { target: { value: addCivilDays(today, -1) } });
    fireEvent.change(screen.getByLabelText(COPY.visitReason), { target: { value: "Control" } });
    fireEvent.submit(date.closest("form")!);
    expect(await screen.findAllByText(COPY.followUpPast)).not.toHaveLength(0);
    expect(submitMutation).not.toHaveBeenCalled();
  });

  it("asks for a reason before booking the next visit", async () => {
    renderFile();
    const date = await screen.findByLabelText("Día de la siguiente visita");
    fireEvent.change(date, { target: { value: later } });
    fireEvent.submit(date.closest("form")!);
    expect(await screen.findAllByText(COPY.visitReasonRequired)).not.toHaveLength(0);
    expect(submitMutation).not.toHaveBeenCalled();
  });

  it("lets staff assign a day when the person has no cupo", async () => {
    registrations.splice(0, registrations.length);
    renderFile();
    expect(await screen.findByText("Sin cupo actual.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: COPY.assignDay })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: COPY.bookFollowUp })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.openDays }));
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(formatCivilDate(later)) }));
    fireEvent.click(screen.getByRole("button", { name: COPY.assignDay }));
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "assign_visit_day",
        expect.objectContaining({
          patient_id: "p1",
          service_date: later,
        }),
      );
    });
    expect(await screen.findByText(COPY.assignDaySaved)).toBeInTheDocument();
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

  it("keeps the cupo day list inside the change-day dialog", async () => {
    renderFile();
    expect(await screen.findByRole("button", { name: COPY.changeDay })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: new RegExp(formatCivilDate(later)) })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.changeDay }));
    const dialog = screen.getByRole("dialog", { name: COPY.changeDay });
    expect(within(dialog).getByRole("radio", { name: new RegExp(formatCivilDate(later)) })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
    expect(screen.queryByRole("dialog", { name: COPY.changeDay })).not.toBeInTheDocument();
    expect(submitMutation).not.toHaveBeenCalled();
  });

  it("lets staff change an upcoming day without the secret code", async () => {
    renderFile();
    fireEvent.click(await screen.findByRole("button", { name: COPY.changeDay }));
    const dialog = screen.getByRole("dialog", { name: COPY.changeDay });
    fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(formatCivilDate(later)) }));
    fireEvent.click(within(dialog).getByRole("button", { name: COPY.changeDay }));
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
    expect(screen.queryByRole("dialog", { name: COPY.changeDay })).not.toBeInTheDocument();
  });

  it("hides change day and cancel cupo after the visit was attended", async () => {
    registrations.splice(0, registrations.length, {
      ...todayRegistration,
      attended_at: "2026-12-22T14:00:00.000Z",
    });
    renderFile();
    expect(await screen.findByText(new RegExp(COPY.attended))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.markAttended })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.changeDay })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.cancelCupo })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: COPY.bookFollowUp })).toBeInTheDocument();
  });

  it("asks staff to confirm before cancelling a cupo", async () => {
    renderFile();
    fireEvent.click(await screen.findByRole("button", { name: COPY.cancelCupo }));
    const dialog = screen.getByRole("dialog", { name: COPY.cancelCupo });
    const confirm = within(dialog).getByRole("button", { name: COPY.cancelCupo });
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
    expect(await screen.findByRole("heading", { name: COPY.visitSheet })).toBeInTheDocument();
    expect(screen.queryByText(COPY.staffWillSearch)).not.toBeInTheDocument();
    const visitSheet = screen.getByRole("heading", { name: COPY.visitSheet }).closest("article");
    expect(visitSheet).toBeTruthy();
    expect(within(visitSheet!).getByText(new RegExp(`Día: ${formatCivilDate(today)}`))).toBeInTheDocument();
    expect(within(visitSheet!).getByText(new RegExp(`${COPY.nextVisit}: ${formatCivilDate(later)}`))).toBeInTheDocument();
    expect(within(visitSheet!).getByText(`${COPY.visitReason}: Control postoperatorio`)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: COPY.bookFollowUp })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar la siguiente cita" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar la siguiente cita" }));
    const followUpCancel = screen.getByRole("dialog", { name: "Cancelar la siguiente cita" });
    expect(within(followUpCancel).getByRole("button", { name: "Cancelar la siguiente cita" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(screen.getByRole("button", { name: COPY.markAttended })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.changeDay }));
    const changeDialog = screen.getByRole("dialog", { name: COPY.changeDay });
    expect(within(changeDialog).queryByRole("radio", { name: new RegExp(formatCivilDate(later)) })).not.toBeInTheDocument();
    fireEvent.click(within(changeDialog).getByRole("radio", { name: new RegExp(formatCivilDate(laterStill)) }));
    fireEvent.click(within(changeDialog).getByRole("button", { name: COPY.changeDay }));
    await waitFor(() => {
      expect(submitMutation).toHaveBeenCalledWith(
        "staff_change_registration_day",
        expect.objectContaining({
          registration_id: "r1",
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
    expect(screen.getByRole("button", { name: COPY.changeDay })).toBeInTheDocument();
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
    const followUpDate = screen.getByLabelText("Día de la siguiente visita");
    expect(followUpDate).toHaveAttribute("min", laterStill);
    fireEvent.change(followUpDate, { target: { value: laterStill } });
    fireEvent.change(screen.getByLabelText(COPY.visitReason), { target: { value: "Control" } });
    fireEvent.submit(followUpDate.closest("form")!);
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

  it("downloads a fresh snapshot when the opened patient is not in the copy", async () => {
    vi.mocked(db.patients.get).mockResolvedValueOnce(undefined).mockResolvedValueOnce(patient);
    renderFile();
    await waitFor(() => expect(refreshSnapshot).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("heading", { name: "María López" })).toBeInTheDocument();
  });

  it("keeps the copy miss sentence when the patient is still absent after a refresh", async () => {
    vi.mocked(db.patients.get).mockResolvedValue(undefined);
    renderFile();
    expect(await screen.findByText(snapshotMiss(formatSnapshotTime(snapshot.downloadedAt)))).toBeInTheDocument();
    expect(refreshSnapshot).toHaveBeenCalledTimes(1);
  });
});
