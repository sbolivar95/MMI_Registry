import { z } from "zod";
import { chartFieldSchemas, refineChart } from "./intake";

const names = {
  given_names: z.string().trim().min(1),
  first_surname: z.string().trim().min(1),
  second_surname: z.string().trim().optional().default(""),
};

const identityMaybeCedula = {
  ...names,
  identifier_value: z.string().trim().optional().default(""),
  identifier_complement: z.string().trim().optional().default(""),
  email: z.string().trim().optional().default(""),
};

const deviceFields = {
  idempotency_key: z.string().uuid(),
  device_id: z.string().uuid(),
  client_timestamp: z.string().datetime({ offset: true }),
};

export const listOpenDaysArgs = z.object({}).strict();

export const listPatientsArgs = z.object({}).strict();

const optionalServiceDate = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()])
  .optional()
  .transform((value) => (value ? value : null));

export const registerSelfArgs = z
  .object({
    ...identityMaybeCedula,
    ...chartFieldSchemas,
    service_date: optionalServiceDate,
    idempotency_key: z.string().uuid(),
  })
  .strict()
  .superRefine(refineChart);

export const findRegistrationArgs = z.object({
  identifier_value: z.string().trim().min(1),
  identifier_complement: z.string().trim().optional().default(""),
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

export const registerPatientArgs = z
  .object({
    ...identityMaybeCedula,
    ...chartFieldSchemas,
    service_date: optionalServiceDate,
    ...deviceFields,
  })
  .strict()
  .superRefine(refineChart);

export const identifyPatientArgs = z.object({
  identifier_value: z.string().trim().min(1),
  identifier_complement: z.string().trim().optional().default(""),
});

export const identifyPatientByNameArgs = z.object({
  given_names: z.string().trim().min(1),
  first_surname: z.string().trim().min(1),
  second_surname: z.string().trim().optional().default(""),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const bookReturnVisitArgs = z
  .object({
    identifier_value: z.string().trim().optional().default(""),
    identifier_complement: z.string().trim().optional().default(""),
    given_names: z.string().trim().optional().default(""),
    first_surname: z.string().trim().optional().default(""),
    second_surname: z.string().trim().optional().default(""),
    birth_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()]).optional().default(null),
    service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotency_key: z.string().uuid(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.identifier_value.trim()) return;
    if (!value.given_names.trim() || !value.first_surname.trim() || !value.birth_date) {
      ctx.addIssue({ code: "custom", message: "Escriba el nombre completo y la fecha de nacimiento." });
    }
  });

export const assignVisitDayArgs = z.object({
  patient_id: z.string().uuid(),
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ...deviceFields,
});

export const bookFollowUpArgs = z.object({
  patient_id: z.string().uuid(),
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  visit_reason: z.string().trim().min(1).max(200),
  ...deviceFields,
});

export const markAttendedArgs = z.object({
  registration_id: z.string().uuid(),
  version: z.number().int().positive(),
  ...deviceFields,
});

export const staffChangeRegistrationDayArgs = z.object({
  registration_id: z.string().uuid(),
  service_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  version: z.number().int().positive(),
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

export const createEventArgs = z
  .object({
    name: z.string().trim().min(1).max(80),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    registration_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1),
    default_capacity: z.number().int().positive(),
    ...deviceFields,
  })
  .superRefine((value, ctx) => {
    if (value.end_date < value.start_date) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "La fecha de fin debe ser posterior al inicio." });
    }
    const unique = new Set(value.registration_dates);
    if (unique.size !== value.registration_dates.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Hay un día de registro repetido." });
    }
    for (const day of value.registration_dates) {
      if (day < value.start_date || day > value.end_date) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Los días de registro deben quedar dentro del evento." });
        break;
      }
    }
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
  capacity: z.number().int().positive(),
  ...deviceFields,
});

export const recordPatientViewArgs = z.object({
  patient_id: z.string().uuid(),
  ...deviceFields,
});

export const rpcSchemas = {
  list_open_days: listOpenDaysArgs,
  list_patients: listPatientsArgs,
  register_self: registerSelfArgs,
  identify_patient: identifyPatientArgs,
  identify_patient_by_name: identifyPatientByNameArgs,
  book_return_visit: bookReturnVisitArgs,
  find_registration: findRegistrationArgs,
  lookup_registration: lookupRegistrationArgs,
  change_registration_day: changeRegistrationDayArgs,
  register_patient: registerPatientArgs,
  assign_visit_day: assignVisitDayArgs,
  book_follow_up: bookFollowUpArgs,
  mark_attended: markAttendedArgs,
  staff_change_registration_day: staffChangeRegistrationDayArgs,
  cancel_registration: cancelRegistrationArgs,
  reissue_secret_code: reissueSecretCodeArgs,
  create_event: createEventArgs,
  open_service_day: openServiceDayArgs,
  close_service_day: closeServiceDayArgs,
  set_capacity: setCapacityArgs,
  record_patient_view: recordPatientViewArgs,
} as const;

export type RpcName = keyof typeof rpcSchemas;

export const QUEUED_RPCS = [
  "register_patient",
  "assign_visit_day",
  "book_follow_up",
  "mark_attended",
  "staff_change_registration_day",
  "cancel_registration",
  "reissue_secret_code",
  "create_event",
  "open_service_day",
  "close_service_day",
  "set_capacity",
  "record_patient_view",
] as const satisfies readonly RpcName[];

export type QueuedRpcName = (typeof QUEUED_RPCS)[number];

export function isQueuedRpc(name: string): name is QueuedRpcName {
  return (QUEUED_RPCS as readonly string[]).includes(name);
}
