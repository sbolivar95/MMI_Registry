export const PERMISSION_KEYS = [
  "days.manage",
  "capacity.manage",
  "patients.register",
  "patients.search",
  "patients.print",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  "days.manage": "Crear eventos y días",
  "capacity.manage": "Cambiar la capacidad",
  "patients.register": "Registrar, agendar la siguiente cita, cancelar y emitir códigos",
  "patients.search": "Buscar pacientes",
  "patients.print": "Imprimir la hoja",
};

export function can(
  profile: { is_super_admin: boolean; permissions: readonly string[] } | null | undefined,
  key: PermissionKey,
): boolean {
  if (!profile) return false;
  if (profile.is_super_admin) return true;
  return profile.permissions.includes(key);
}
