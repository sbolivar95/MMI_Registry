export type IdentityValues = {
  given_names: string;
  first_surname: string;
  second_surname: string;
  identifier_value: string;
  identifier_complement: string;
};

export type IdentityErrors = Partial<Record<keyof IdentityValues, string>>;

export function readIdentity(form: FormData): IdentityValues {
  return {
    given_names: String(form.get("given_names") ?? ""),
    first_surname: String(form.get("first_surname") ?? ""),
    second_surname: String(form.get("second_surname") ?? ""),
    identifier_value: String(form.get("identifier_value") ?? ""),
    identifier_complement: String(form.get("identifier_complement") ?? ""),
  };
}

export function identityErrors(
  values: IdentityValues,
  options: { requireCedula?: boolean } = {},
): IdentityErrors {
  const errors: IdentityErrors = {};
  if (!values.given_names.trim()) errors.given_names = "Escriba los nombres.";
  if (!values.first_surname.trim()) errors.first_surname = "Escriba el primer apellido.";
  if (options.requireCedula !== false && !values.identifier_value.trim()) {
    errors.identifier_value = "Escriba la cédula de identidad.";
  }
  return errors;
}
