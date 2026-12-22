import type { StoredIntake } from "@mmi/shared";

export type RegistrationView = {
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  identifier_value: string;
  identifier_complement: string;
  email: string | null;
  service_date: string | null;
  version: number | null;
  registration_id: string | null;
  next_service_date?: string | null;
  next_registration_id?: string | null;
  next_version?: number | null;
  visit_reason?: string | null;
  next_visit_reason?: string | null;
  chart: StoredIntake;
};

export function displayedVisitReason(view: {
  next_service_date?: string | null;
  next_visit_reason?: string | null;
  visit_reason?: string | null;
}): string {
  const reason = view.next_service_date ? view.next_visit_reason : view.visit_reason;
  return (reason ?? "").trim();
}

export type IdentifyResult = {
  status: "unknown" | "upcoming" | "returning";
  patient_id?: string;
  given_names?: string;
  first_surname?: string;
  second_surname?: string | null;
  identifier_value?: string;
  identifier_complement?: string;
  email?: string | null;
  service_date?: string;
  version?: number;
  registration_id?: string;
  next_service_date?: string | null;
  next_registration_id?: string | null;
  next_version?: number | null;
  visit_reason?: string | null;
  next_visit_reason?: string | null;
  birth_date?: string;
  chart?: StoredIntake;
};

export function asRegistrationView(result: IdentifyResult): RegistrationView | null {
  if (
    result.status !== "upcoming" ||
    !result.given_names ||
    !result.first_surname ||
    !result.identifier_value ||
    !result.service_date ||
    !result.registration_id ||
    result.version == null ||
    !result.chart
  ) {
    return null;
  }
  return {
    given_names: result.given_names,
    first_surname: result.first_surname,
    second_surname: result.second_surname ?? "",
    identifier_value: result.identifier_value,
    identifier_complement: result.identifier_complement ?? "",
    email: result.email ?? null,
    service_date: result.service_date,
    version: result.version,
    registration_id: result.registration_id,
    next_service_date: result.next_service_date ?? null,
    next_registration_id: result.next_registration_id ?? null,
    next_version: result.next_version ?? null,
    visit_reason: result.visit_reason ?? null,
    next_visit_reason: result.next_visit_reason ?? null,
    chart: result.chart,
  };
}
