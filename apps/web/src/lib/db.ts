import Dexie, { type Table } from "dexie";
import type { OutboxStatus, PermissionKey, QueuedRpcName, StoredIntake } from "@mmi/shared";

export type StaffProfile = {
  id: string;
  email: string;
  display_name: string;
  is_super_admin: boolean;
  permissions: PermissionKey[];
};

export type RegistryEvent = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  registration_end_date: string;
  registration_dates: string[];
  default_capacity: number;
  local: boolean;
  localKey: string | null;
};

export type ServiceDay = {
  id: string;
  event_id?: string | null;
  service_date: string;
  capacity: number;
  status: "open" | "closed";
  local: boolean;
  localKey: string | null;
};

export type PatientRecord = {
  id: string;
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  identifier_type?: "cedula" | "none";
  identifier_value: string;
  identifier_complement: string;
  email: string | null;
  chart: StoredIntake | null;
  local: boolean;
  localKey: string | null;
};

export type RegistrationRecord = {
  id: string;
  patient_id: string;
  service_day_id: string | null;
  event_id?: string | null;
  status: "active" | "cancelled" | "completed";
  ticket_number: number | null;
  list_letter?: string | null;
  list_number?: number | null;
  version: number;
  source: string;
  visit_reason?: string;
  attended_at?: string | null;
  provisional_ref: string | null;
  local: boolean;
  localKey: string | null;
};

export type OutboxItem = {
  idempotencyKey: string;
  rpcName: QueuedRpcName;
  args: Record<string, unknown>;
  status: OutboxStatus;
  lastError: string | null;
  attempts: number;
  createdAt: string;
  actorUserId: string;
  deviceId: string;
};

export type SnapshotMeta = {
  id: "snapshot";
  downloadedAt: string | null;
  deviceId: string;
  localSequence: number;
  profile: StaffProfile | null;
};

export type PrintOnce = {
  idempotencyKey: string;
  secretCode: string;
  ticketNumber: number | null;
  listCode?: string | null;
  patientName: string;
  serviceDate: string;
  cedula: string;
  purpose?: "print" | "share";
  phone?: string | null;
  path?: string;
};

class RegistryDb extends Dexie {
  meta!: Table<SnapshotMeta, string>;
  events!: Table<RegistryEvent, string>;
  days!: Table<ServiceDay, string>;
  patients!: Table<PatientRecord, string>;
  registrations!: Table<RegistrationRecord, string>;
  outbox!: Table<OutboxItem, string>;
  printOnce!: Table<PrintOnce, string>;

  constructor() {
    super("mmi-registry");
    this.version(1).stores({
      meta: "id",
      days: "id, service_date, localKey",
      patients: "id, identifier_value, localKey",
      registrations: "id, patient_id, service_day_id, localKey",
      outbox: "idempotencyKey, status, createdAt",
      printOnce: "idempotencyKey",
    });
    this.version(2).stores({
      meta: "id",
      events: "id, start_date, localKey",
      days: "id, service_date, event_id, localKey",
      patients: "id, identifier_value, localKey",
      registrations: "id, patient_id, service_day_id, event_id, localKey",
      outbox: "idempotencyKey, status, createdAt",
      printOnce: "idempotencyKey",
    });
  }
}

export const db = new RegistryDb();

export async function ensureDevice(): Promise<SnapshotMeta> {
  const existing = await db.meta.get("snapshot");
  if (existing) return existing;
  const created: SnapshotMeta = {
    id: "snapshot",
    downloadedAt: null,
    deviceId: crypto.randomUUID(),
    localSequence: 0,
    profile: null,
  };
  await db.meta.put(created);
  return created;
}

export async function nextProvisionalRef(): Promise<string> {
  const meta = await ensureDevice();
  const sequence = meta.localSequence + 1;
  await db.meta.put({ ...meta, localSequence: sequence });
  return `${meta.deviceId.slice(0, 4).toUpperCase()}-${sequence}`;
}
