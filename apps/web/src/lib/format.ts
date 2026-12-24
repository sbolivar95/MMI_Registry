const TIME_ZONE = "America/La_Paz";

export function formatChartDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

export function formatCivilDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("es-BO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(Date.UTC(year, month - 1, day, 16, 0, 0)));
}

export function formatSnapshotTime(iso: string): string {
  const value = new Date(iso);
  const date = new Intl.DateTimeFormat("es-BO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TIME_ZONE,
  }).format(value);
  const time = new Intl.DateTimeFormat("es-BO", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TIME_ZONE,
  }).format(value);
  return `${date}, ${time}`;
}

export function fullName(person: {
  given_names: string;
  first_surname: string;
  second_surname?: string | null;
}): string {
  return [person.given_names, person.first_surname, person.second_surname]
    .filter((part) => part && part.trim().length > 0)
    .join(" ");
}

export function cedulaLabel(value: string, complement: string): string {
  return complement ? `${value}-${complement}` : value;
}

export function identityLabel(
  value: string,
  complement: string,
  type: string = "cedula",
): string {
  if (type === "none" || !value.trim()) return "Sin cédula";
  return cedulaLabel(value, complement);
}
