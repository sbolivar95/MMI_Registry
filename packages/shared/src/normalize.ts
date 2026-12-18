export function normalizeIdentifierValue(value: string): string {
  return value.trim().replace(/\s+/g, "");
}

export function normalizePersonName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function normalizeComplement(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}

export function normalizeSecretCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Groups a secret code for display. New codes are six digits (`482-193`). Older codes are nine characters (`4K7-MQ2-9P3`). */
export function formatSecretCode(normalized: string): string {
  const chars = normalized.slice(0, 9);
  return [chars.slice(0, 3), chars.slice(3, 6), chars.slice(6, 9)]
    .filter((part) => part.length > 0)
    .join("-");
}
