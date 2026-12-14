export type IdentityValues = {
  given_names: string;
  first_surname: string;
  second_surname: string;
  identifier_value: string;
  identifier_complement: string;
  email: string;
};

export type IdentityErrors = Partial<Record<keyof IdentityValues, string>>;

export function readIdentity(form: FormData): IdentityValues {
  return {
    given_names: String(form.get("given_names") ?? ""),
    first_surname: String(form.get("first_surname") ?? ""),
    second_surname: String(form.get("second_surname") ?? ""),
    identifier_value: String(form.get("identifier_value") ?? ""),
    identifier_complement: String(form.get("identifier_complement") ?? ""),
    email: String(form.get("email") ?? ""),
  };
}

export function identityErrors(values: IdentityValues, emailRequired = false): IdentityErrors {
  const errors: IdentityErrors = {};
  if (!values.given_names.trim()) errors.given_names = "Escriba los nombres.";
  if (!values.first_surname.trim()) errors.first_surname = "Escriba el primer apellido.";
  if (!values.identifier_value.trim()) errors.identifier_value = "Escriba la cédula de identidad.";
  const email = values.email.trim();
  if (emailRequired && !email) errors.email = "Escriba el correo.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Revise el correo. Si no tiene, déjelo en blanco.";
  }
  return errors;
}

export function IdentityFields({
  errors = {},
}: {
  errors?: IdentityErrors;
}) {
  return (
    <>
      <label className="field">
        <span className="field-label">Nombres</span>
        <input
          name="given_names"
          autoComplete="given-name"
          aria-invalid={errors.given_names ? true : undefined}
        />
        {errors.given_names ? <span className="field-error">{errors.given_names}</span> : null}
      </label>
      <label className="field">
        <span className="field-label">Primer apellido</span>
        <input
          name="first_surname"
          autoComplete="family-name"
          aria-invalid={errors.first_surname ? true : undefined}
        />
        {errors.first_surname ? <span className="field-error">{errors.first_surname}</span> : null}
      </label>
      <label className="field">
        <span className="field-label">Segundo apellido (si tiene)</span>
        <input name="second_surname" autoComplete="family-name" />
      </label>
      <label className="field">
        <span className="field-label">Cédula de identidad</span>
        <input
          name="identifier_value"
          inputMode="numeric"
          aria-invalid={errors.identifier_value ? true : undefined}
        />
        {errors.identifier_value ? <span className="field-error">{errors.identifier_value}</span> : null}
      </label>
      <label className="field">
        <span className="field-label">Complemento (si tiene)</span>
        <input name="identifier_complement" />
      </label>
      <label className="field">
        <span className="field-label">Correo (opcional, para recibir una copia del código)</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          aria-invalid={errors.email ? true : undefined}
        />
        {errors.email ? <span className="field-error">{errors.email}</span> : null}
      </label>
    </>
  );
}
