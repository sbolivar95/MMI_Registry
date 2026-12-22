import { formatListCode, nextReplayStep, rpcSchemas, storedIntake, todayInLaPaz, type QueuedRpcName, type StoredIntake } from "@mmi/shared";
import { db, ensureDevice, nextProvisionalRef, type PrintOnce, type StaffProfile } from "./db";
import { fullName } from "./format";
import { callRpc, RpcError } from "./rpc";
import { requireClient } from "./supabase";

export type SnapshotPayload = {
  server_time: string;
  profile: StaffProfile;
  events?: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    registration_end_date: string;
    registration_dates: string[];
    default_capacity: number;
  }[];
  service_days: {
    id: string;
    event_id?: string | null;
    service_date: string;
    capacity: number;
    status: "open" | "closed";
  }[];
  registrations: {
    id: string;
    patient_id: string;
    service_day_id: string | null;
    event_id?: string | null;
    status: "active" | "cancelled" | "completed";
    ticket_number: number | null;
    list_letter?: string | null;
    list_number?: number | null;
    list_code?: string | null;
    version: number;
    source: string;
    visit_reason?: string;
    attended_at?: string | null;
  }[];
  patients: {
    id: string;
    given_names: string;
    first_surname: string;
    second_surname: string | null;
    identifier_type?: "cedula" | "none";
    identifier_value: string;
    identifier_complement: string;
    email: string | null;
    chart: StoredIntake | null;
  }[];
};

type RegisterResult = {
  patient_id: string;
  registration_id: string;
  service_date: string;
  ticket_number: number;
  list_letter?: string | null;
  list_number?: number | null;
  list_code?: string | null;
  version: number;
  secret_code?: string | null;
};

export async function deviceFields(idempotencyKey = crypto.randomUUID()) {
  const meta = await ensureDevice();
  return {
    idempotency_key: idempotencyKey,
    device_id: meta.deviceId,
    client_timestamp: new Date().toISOString(),
  };
}

export async function replaceSnapshot(payload: SnapshotPayload) {
  const meta = await ensureDevice();
  const [localEvents, localDays, localPatients, localRegistrations] = await Promise.all([
    db.events.filter((row) => row.local).toArray(),
    db.days.filter((row) => row.local).toArray(),
    db.patients.filter((row) => row.local).toArray(),
    db.registrations.filter((row) => row.local).toArray(),
  ]);
  await db.transaction("rw", db.meta, db.events, db.days, db.patients, db.registrations, async () => {
    await db.events.clear();
    await db.days.clear();
    await db.patients.clear();
    await db.registrations.clear();
    await db.events.bulkPut([
      ...(payload.events ?? []).map((event) => ({
        ...event,
        registration_dates:
          event.registration_dates && event.registration_dates.length > 0
            ? event.registration_dates
            : payload.service_days
                .filter((day) => day.event_id === event.id)
                .map((day) => day.service_date)
                .sort(),
        local: false,
        localKey: null,
      })),
      ...localEvents,
    ]);
    await db.days.bulkPut([
      ...payload.service_days.map((day) => ({ ...day, local: false, localKey: null })),
      ...localDays,
    ]);
    await db.patients.bulkPut([
      ...payload.patients.map((patient) => ({
        ...patient,
        chart: patient.chart ?? null,
        local: false,
        localKey: null,
      })),
      ...localPatients,
    ]);
    await db.registrations.bulkPut([
      ...payload.registrations.map((registration) => ({
        ...registration,
        provisional_ref: null,
        local: false,
        localKey: null,
      })),
      ...localRegistrations,
    ]);
    await db.meta.put({
      ...meta,
      downloadedAt: payload.server_time,
      profile: payload.profile,
    });
  });
}

async function dropLocal(idempotencyKey: string) {
  await db.patients.where("localKey").equals(idempotencyKey).delete();
  await db.registrations.where("localKey").equals(idempotencyKey).delete();
  await db.days.where("localKey").equals(idempotencyKey).delete();
  await db.events.where("localKey").equals(idempotencyKey).delete();
}

function pokeDesk() {
  window.dispatchEvent(new Event("mmi-desk"));
}

async function rememberPrint(idempotencyKey: string, result: RegisterResult, args: Record<string, unknown>) {
  if (!result.secret_code) return;
  const row: PrintOnce = {
    idempotencyKey,
    secretCode: result.secret_code,
    ticketNumber: result.ticket_number,
    listCode: result.list_code ?? formatListCode(result.list_letter, result.list_number),
    patientName: fullName({
      given_names: String(args.given_names ?? ""),
      first_surname: String(args.first_surname ?? ""),
      second_surname: String(args.second_surname ?? ""),
    }),
    serviceDate: String(result.service_date ?? args.service_date ?? "") || "",
    cedula: String(args.identifier_value ?? "").trim()
      ? String(args.identifier_complement ? `${args.identifier_value}-${args.identifier_complement}` : args.identifier_value)
      : "Sin cédula",
    path: window.location.pathname,
  };
  await db.printOnce.put(row);
  pokeDesk();
}

async function rememberSharedCode(idempotencyKey: string, result: RegisterResult, args: Record<string, unknown>) {
  if (!result.secret_code) return;
  const patientId = String(args.patient_id ?? "");
  const patient = patientId ? await db.patients.get(patientId) : undefined;
  const row: PrintOnce = {
    idempotencyKey,
    secretCode: result.secret_code,
    ticketNumber: null,
    patientName: patient ? fullName(patient) : "",
    serviceDate: "",
    cedula: "",
    purpose: "share",
    phone: patient?.chart?.phone_primary ?? null,
    path: window.location.pathname,
  };
  await db.printOnce.put(row);
  pokeDesk();
}

async function applyOptimistic(name: QueuedRpcName, args: Record<string, unknown>, idempotencyKey: string) {
  if (name === "create_event") {
    const id = crypto.randomUUID();
    const start = String(args.start_date);
    const end = String(args.end_date);
    const dates = Array.isArray(args.registration_dates)
      ? args.registration_dates.map(String).filter(Boolean).sort()
      : [];
    const capacity = Number(args.default_capacity);
    const today = todayInLaPaz();
    await db.events.put({
      id,
      name: String(args.name),
      start_date: start,
      end_date: end,
      registration_end_date: dates[dates.length - 1] ?? end,
      registration_dates: dates,
      default_capacity: capacity,
      local: true,
      localKey: idempotencyKey,
    });
    const localDays = dates.map((serviceDate) => ({
      id: crypto.randomUUID(),
      event_id: id,
      service_date: serviceDate,
      capacity,
      status: serviceDate < today ? ("closed" as const) : ("open" as const),
      local: true,
      localKey: idempotencyKey,
    }));
    if (localDays.length) await db.days.bulkPut(localDays);
  }
  if (name === "open_service_day") {
    const serviceDate = String(args.service_date);
    const existing = await db.days.where("service_date").equals(serviceDate).first();
    if (existing) {
      await db.days.put({ ...existing, status: "open" });
    } else {
      await db.days.put({
        id: crypto.randomUUID(),
        service_date: serviceDate,
        capacity: Number(args.capacity),
        status: "open",
        local: true,
        localKey: idempotencyKey,
      });
    }
  }
  if (name === "set_capacity") {
    const day = await db.days.where("service_date").equals(String(args.service_date)).first();
    if (day) await db.days.put({ ...day, capacity: Number(args.capacity) });
  }
  if (name === "close_service_day") {
    const day = await db.days.where("service_date").equals(String(args.service_date)).first();
    if (day) await db.days.put({ ...day, status: "closed" });
  }
  if (name === "register_patient") {
    const provisional = await nextProvisionalRef();
    const patientId = crypto.randomUUID();
    const serviceDate = args.service_date ? String(args.service_date) : "";
    const day = serviceDate ? await db.days.where("service_date").equals(serviceDate).first() : undefined;
    await db.patients.put({
      id: patientId,
      given_names: String(args.given_names),
      first_surname: String(args.first_surname),
      second_surname: String(args.second_surname ?? "") || null,
      identifier_type: String(args.identifier_value ?? "").trim() ? "cedula" : "none",
      identifier_value: String(args.identifier_value).replace(/\s+/g, ""),
      identifier_complement: String(args.identifier_complement ?? "").toUpperCase(),
      email: String(args.email ?? "") || null,
      chart: storedIntake({
        birth_date: String(args.birth_date ?? ""),
        has_disability: args.has_disability === true,
        disability_detail: String(args.disability_detail ?? ""),
        address: String(args.address ?? ""),
        occupation: String(args.occupation ?? ""),
        has_glasses: args.has_glasses === true,
        gender: args.gender === "F" ? "F" : "M",
        phone_primary: String(args.phone_primary ?? ""),
        phone_secondary: String(args.phone_secondary ?? ""),
        has_allergies: args.has_allergies === true,
        allergy_detail: String(args.allergy_detail ?? ""),
        main_problems: Array.isArray(args.main_problems) ? args.main_problems.map(String) : [],
        history: Array.isArray(args.history) ? args.history.map(String) : [],
        history_other: String(args.history_other ?? ""),
      }),
      local: true,
      localKey: idempotencyKey,
    });
    if (serviceDate) {
      await db.registrations.put({
        id: crypto.randomUUID(),
        patient_id: patientId,
        service_day_id: day?.id ?? `local-${serviceDate}`,
        status: "active",
        ticket_number: null,
        version: 1,
        source: "admin_app",
        visit_reason: "",
        attended_at: null,
        provisional_ref: provisional,
        local: true,
        localKey: idempotencyKey,
      });
    }
  }
  if (name === "assign_visit_day") {
    const provisional = await nextProvisionalRef();
    const serviceDate = String(args.service_date);
    const day = await db.days.where("service_date").equals(serviceDate).first();
    await db.registrations.put({
      id: crypto.randomUUID(),
      patient_id: String(args.patient_id),
      service_day_id: day?.id ?? `local-${serviceDate}`,
      status: "active",
      ticket_number: null,
      version: 1,
      source: "admin_app",
      visit_reason: "",
      attended_at: null,
      provisional_ref: provisional,
      local: true,
      localKey: idempotencyKey,
    });
  }
  if (name === "book_follow_up") {
    const provisional = await nextProvisionalRef();
    const serviceDate = String(args.service_date);
    let day = await db.days.where("service_date").equals(serviceDate).first();
    if (!day) {
      day = {
        id: `local-${serviceDate}`,
        service_date: serviceDate,
        capacity: 1,
        status: "closed",
        local: true,
        localKey: idempotencyKey,
      };
      await db.days.put(day);
    }
    await db.registrations.put({
      id: crypto.randomUUID(),
      patient_id: String(args.patient_id),
      service_day_id: day.id,
      status: "active",
      ticket_number: null,
      version: 1,
      source: "admin_app",
      visit_reason: String(args.visit_reason ?? ""),
      attended_at: null,
      provisional_ref: provisional,
      local: true,
      localKey: idempotencyKey,
    });
  }
  if (name === "mark_attended") {
    const registration = await db.registrations.get(String(args.registration_id));
    if (registration) {
      await db.registrations.put({
        ...registration,
        attended_at: new Date().toISOString(),
        version: registration.version + 1,
      });
    }
  }
  if (name === "staff_change_registration_day") {
    const registration = await db.registrations.get(String(args.registration_id));
    const day = await db.days.where("service_date").equals(String(args.service_date)).first();
    if (registration) {
      await db.registrations.put({
        ...registration,
        service_day_id: day?.id ?? registration.service_day_id,
        ticket_number: null,
        version: registration.version + 1,
      });
    }
  }
  if (name === "cancel_registration") {
    const registration = await db.registrations.get(String(args.registration_id));
    if (registration) await db.registrations.put({ ...registration, status: "cancelled" });
  }
}

export async function queueMutation(name: QueuedRpcName, args: Record<string, unknown>) {
  const parsed = rpcSchemas[name].parse(args);
  const meta = await ensureDevice();
  const idempotencyKey = String(parsed.idempotency_key);
  await applyOptimistic(name, parsed, idempotencyKey);
  await db.outbox.put({
    idempotencyKey,
    rpcName: name,
    args: parsed,
    status: "pending",
    lastError: null,
    attempts: 0,
    createdAt: new Date().toISOString(),
    actorUserId: meta.profile?.id ?? "",
    deviceId: meta.deviceId,
  });
  pokeDesk();
}

export async function submitMutation(name: QueuedRpcName, args: Record<string, unknown>) {
  const parsed = rpcSchemas[name].parse(args);
  if (!navigator.onLine) {
    await queueMutation(name, parsed);
    return null;
  }
  try {
    const result = await callRpc<RegisterResult | Record<string, unknown>>(name, parsed);
    if (
      name !== "reissue_secret_code" &&
      result &&
      typeof result === "object" &&
      "secret_code" in result &&
      result.secret_code
    ) {
      await rememberPrint(String(parsed.idempotency_key), result as RegisterResult, parsed);
    }
    await refreshSnapshot();
    pokeDesk();
    return result;
  } catch (error) {
    if (error instanceof RpcError && error.kind === "attention") throw error;
    await queueMutation(name, parsed);
    return null;
  }
}

export async function refreshSnapshot() {
  const payload = await callRpc<SnapshotPayload>("download_snapshot", {});
  await replaceSnapshot(payload);
  return payload;
}

export async function replayQueue() {
  const client = requireClient();
  const { data, error } = await client.auth.refreshSession();
  const sessionReady = Boolean(data.session) && !error;
  for (let guard = 0; guard < 50; guard += 1) {
    const items = (await db.outbox.orderBy("createdAt").toArray()).map((item) => ({
      idempotencyKey: item.idempotencyKey,
      status: item.status,
    }));
    const step = nextReplayStep(items, sessionReady);
    if (step.type === "refresh_failed" || step.type === "wait" || step.type === "idle") return step.type;
    if (step.type === "download") {
      await refreshSnapshot();
      await db.outbox.where("status").equals("synced").delete();
      return "downloaded";
    }
    const item = await db.outbox.get(step.idempotencyKey);
    if (!item) return "idle";
    await db.outbox.put({ ...item, status: "sending" });
    try {
      const result = await callRpc<RegisterResult | Record<string, unknown>>(item.rpcName, item.args);
      if (result && typeof result === "object" && "secret_code" in result && result.secret_code) {
        if (item.rpcName === "reissue_secret_code") {
          await rememberSharedCode(item.idempotencyKey, result as RegisterResult, item.args);
        } else {
          await rememberPrint(item.idempotencyKey, result as RegisterResult, item.args);
        }
      }
      await dropLocal(item.idempotencyKey);
      await db.outbox.put({ ...item, status: "synced", lastError: null });
    } catch (error) {
      const rpcError = error instanceof RpcError ? error : new RpcError("No hay conexión.", "retry", null);
      if (rpcError.kind === "attention") {
        await db.outbox.put({
          ...item,
          status: "needs_attention",
          lastError: rpcError.message,
          attempts: item.attempts + 1,
        });
        return "attention";
      }
      await db.outbox.put({
        ...item,
        status: "pending",
        lastError: rpcError.message,
        attempts: item.attempts + 1,
      });
      return "retry";
    }
  }
  return "limit";
}

export async function discardOutboxItem(idempotencyKey: string) {
  await dropLocal(idempotencyKey);
  await db.outbox.delete(idempotencyKey);
}

export async function retryOutboxItem(idempotencyKey: string) {
  const item = await db.outbox.get(idempotencyKey);
  if (!item) return;
  await db.outbox.put({ ...item, status: "pending", lastError: null });
}
