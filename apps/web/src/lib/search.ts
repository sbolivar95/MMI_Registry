export function foldSearch(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-.]/g, "");
}

export function parseCedulaQuery(query: string) {
  const compact = foldSearch(query).replace(/\s+/g, "");
  const match = compact.match(/^(\d+)([a-z])?$/i);
  if (!match) return null;
  return { identifier_value: match[1], identifier_complement: (match[2] ?? "").toUpperCase() };
}

export function matchesStaffSearch(
  person: {
    given_names: string;
    first_surname: string;
    second_surname?: string | null;
    identifier_value?: string | null;
    identifier_complement?: string | null;
    list_code?: string | null;
  },
  query: string,
) {
  const tokens = foldSearch(query)
    .split(/\s+/)
    .map((token) => token.replace(/\s+/g, ""))
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = foldSearch(
    [
      person.given_names,
      person.first_surname,
      person.second_surname ?? "",
      person.identifier_value ?? "",
      person.identifier_complement ?? "",
      `${person.identifier_value ?? ""}${person.identifier_complement ?? ""}`,
      person.list_code ?? "",
    ].join(" "),
  );
  const compact = haystack.replace(/\s+/g, "");
  return tokens.every((token) => haystack.includes(token) || compact.includes(token));
}
