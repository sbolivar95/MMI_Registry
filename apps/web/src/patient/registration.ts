import type { StoredIntake } from "@mmi/shared";

export type RegistrationView = {
  given_names: string;
  first_surname: string;
  second_surname: string | null;
  identifier_value: string;
  identifier_complement: string;
  email: string | null;
  service_date: string;
  version: number;
  registration_id: string;
  chart: StoredIntake;
};

export type IdentifyResult = {
  status: "unknown" | "upcoming" | "returning";
  given_names?: string;
  first_surname?: string;
  second_surname?: string | null;
  identifier_value?: string;
  identifier_complement?: string;
  email?: string | null;
  service_date?: string;
  version?: number;
  registration_id?: string;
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
    chart: result.chart,
  };
}
