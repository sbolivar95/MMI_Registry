import { z } from "zod";

const identity = {
  given_names: z.string().trim().min(1),
  first_surname: z.string().trim().min(1),
  second_surname: z.string().trim().optional().default(""),
  identifier_value: z.string().trim().min(1),
  identifier_complement: z.string().trim().optional().default(""),
  email: z.string().trim().optional().default(""),
};

const deviceFields = {
  idempotency_key: z.string().uuid(),
  device_id: z.string().uuid(),
  client_timestamp: z.string().datetime({ offset: true }),
};

export const listOpenDaysArgs = z.object({}).strict();

export const registerSelfArgs = z.object({
  ...identity,
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  idempotency_key: z.string().uuid(),
});

export const lookupRegistrationArgs = z.object({
  identifier_value: z.string().trim().min(1),
  identifier_complement: z.string().trim().optional().default(""),
  secret_code: z.string().trim().min(1),
});

export const changeRegistrationDayArgs = z.object({
  identifier_value: z.string().trim().min(1),
  identifier_complement: z.string().trim().optional().default(""),
  secret_code: z.string().trim().min(1),
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  version: z.number().int().positive(),
  idempotency_key: z.string().uuid(),
});

export const registerPatientArgs = z.object({
  ...identity,
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ...deviceFields,
});

export const cancelRegistrationArgs = z.object({
  registration_id: z.string().uuid(),
  version: z.number().int().positive(),
  ...deviceFields,
});

export const reissueSecretCodeArgs = z.object({
  patient_id: z.string().uuid(),
  ...deviceFields,
});

export const openServiceDayArgs = z.object({
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  capacity: z.number().int().positive(),
  ...deviceFields,
});

export const closeServiceDayArgs = z.object({
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ...deviceFields,
});

export const setCapacityArgs = z.object({
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  capacity: z.number().int().nonnegative(),
  ...deviceFields,
});

export const recordPatientViewArgs = z.object({
  patient_id: z.string().uuid(),
  ...deviceFields,
});

export const rpcSchemas = {
  list_open_days: listOpenDaysArgs,
  register_self: registerSelfArgs,
  lookup_registration: lookupRegistrationArgs,
  change_registration_day: changeRegistrationDayArgs,
  register_patient: registerPatientArgs,
  cancel_registration: cancelRegistrationArgs,
  reissue_secret_code: reissueSecretCodeArgs,
  open_service_day: openServiceDayArgs,
  close_service_day: closeServiceDayArgs,
  set_capacity: setCapacityArgs,
  record_patient_view: recordPatientViewArgs,
} as const;

export type RpcName = keyof typeof rpcSchemas;

export const QUEUED_RPCS = [
  "register_patient",
  "cancel_registration",
  "reissue_secret_code",
  "open_service_day",
  "close_service_day",
  "set_capacity",
  "record_patient_view",
] as const satisfies readonly RpcName[];

export type QueuedRpcName = (typeof QUEUED_RPCS)[number];

export function isQueuedRpc(name: string): name is QueuedRpcName {
  return (QUEUED_RPCS as readonly string[]).includes(name);
}
