export const PERMISSION_KEYS = [
  "days.manage",
  "capacity.manage",
  "patients.register",
  "patients.search",
  "patients.print",
  "patients.activity.read",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  "days.manage": "Abrir y cerrar días",
  "capacity.manage": "Cambiar la capacidad",
  "patients.register": "Registrar, cancelar y emitir códigos",
  "patients.search": "Buscar pacientes",
  "patients.print": "Imprimir la hoja",
  "patients.activity.read": "Ver la actividad del paciente",
};
