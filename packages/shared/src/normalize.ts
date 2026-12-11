export function normalizeIdentifierValue(value: string): string {
  return value.trim().replace(/\s+/g, "");
}

export function normalizeComplement(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}

export function normalizeSecretCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatSecretCode(normalized: string): string {
  const chars = normalized.slice(0, 9);
  return [chars.slice(0, 3), chars.slice(3, 6), chars.slice(6, 9)]
    .filter((part) => part.length > 0)
    .join("-");
}

export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return email.length === 0 ? null : email;
}
