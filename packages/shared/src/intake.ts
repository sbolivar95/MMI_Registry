import { z } from "zod";

/** Patient questions on the ophthalmic chart, through “Have you had”. */
export const MAIN_PROBLEMS = ["poor_vision_far", "poor_vision_near", "blindness", "pain"] as const;
export const HISTORY_CONDITIONS = [
  "eye_surgery",
  "eye_injury",
  "cataracts",
  "glaucoma",
  "diabetes",
  "high_blood_pressure",
] as const;

export type MainProblem = (typeof MAIN_PROBLEMS)[number];
export type HistoryCondition = (typeof HISTORY_CONDITIONS)[number];

export const MAIN_PROBLEM_LABELS: Record<MainProblem, string> = {
  poor_vision_far: "Visión pobre de lejos",
  poor_vision_near: "Visión pobre de cerca",
  blindness: "Ceguera",
  pain: "Dolor",
};

export const HISTORY_LABELS: Record<HistoryCondition, string> = {
  eye_surgery: "Cirugía en el ojo",
  eye_injury: "Lesión en el ojo",
  cataracts: "Cataratas",
  glaucoma: "Glaucoma",
  diabetes: "Diabetes",
  high_blood_pressure: "Presión alta",
};

const PROBLEM_FLAGS = {
  poor_vision_far: "problem_poor_vision_far",
  poor_vision_near: "problem_poor_vision_near",
  blindness: "problem_blindness",
  pain: "problem_pain",
} as const;

const HISTORY_FLAGS = {
  eye_surgery: "history_eye_surgery",
  eye_injury: "history_eye_injury",
  cataracts: "history_cataracts",
  glaucoma: "history_glaucoma",
  diabetes: "history_diabetes",
  high_blood_pressure: "history_high_blood_pressure",
} as const;

export type StoredIntake = {
  birth_date: string;
  has_disability: boolean;
  disability_detail: string;
  address: string;
  occupation: string;
  has_glasses: boolean;
  gender: "M" | "F";
  phone_primary: string;
  phone_secondary: string;
  has_allergies: boolean;
  allergy_detail: string;
  problem_poor_vision_far: boolean;
  problem_poor_vision_near: boolean;
  problem_blindness: boolean;
  problem_pain: boolean;
  history_eye_surgery: boolean;
  history_eye_injury: boolean;
  history_cataracts: boolean;
  history_glaucoma: boolean;
  history_diabetes: boolean;
  history_high_blood_pressure: boolean;
  history_other: string;
};

export function todayInLaPaz(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .slice(0, 10);
}

export function addCivilDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function civilDateRange(start: string, end: string): string[] {
  if (!isRealIsoDate(start) || !isRealIsoDate(end) || end < start) return [];
  const days: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addCivilDays(cursor, 1)) {
    days.push(cursor);
  }
  return days;
}

export function ageYears(birthDate: string, today = todayInLaPaz()): number | null {
  if (!isRealIsoDate(birthDate) || birthDate < "1900-01-01" || birthDate > today) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = today.split("-").map(Number);
  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) age -= 1;
  return age;
}

export const chartFieldSchemas = {
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  has_disability: z.boolean(),
  disability_detail: z.string().trim().max(240).default(""),
  address: z.string().trim().min(1).max(240),
  occupation: z.string().trim().min(1).max(120),
  has_glasses: z.boolean(),
  gender: z.enum(["M", "F"]),
  phone_primary: z.string().trim().min(1).max(40),
  phone_secondary: z.string().trim().max(40).default(""),
  has_allergies: z.boolean(),
  allergy_detail: z.string().trim().max(240).default(""),
  main_problems: z
    .array(z.enum(MAIN_PROBLEMS))
    .min(1)
    .transform((items) => [...new Set(items)]),
  history: z
    .array(z.enum(HISTORY_CONDITIONS))
    .default([])
    .transform((items) => [...new Set(items)]),
  history_other: z.string().trim().max(240).default(""),
};

export function refineChart(
  value: {
    birth_date: string;
    has_disability: boolean;
    disability_detail: string;
    has_allergies: boolean;
    allergy_detail: string;
  },
  ctx: z.RefinementCtx,
) {
  if (!isRealIsoDate(value.birth_date) || value.birth_date < "1900-01-01" || value.birth_date > todayInLaPaz()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["birth_date"], message: "Revise la fecha de nacimiento." });
  }
  if (value.has_disability && value.disability_detail.trim() === "") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["disability_detail"], message: "Escriba cuál discapacidad." });
  }
  if (value.has_allergies && value.allergy_detail.trim() === "") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["allergy_detail"], message: "Escriba cuáles alergias." });
  }
}

export function storedIntake(input: {
  birth_date: string;
  has_disability: boolean;
  disability_detail?: string;
  address: string;
  occupation: string;
  has_glasses: boolean;
  gender: "M" | "F";
  phone_primary: string;
  phone_secondary?: string;
  has_allergies: boolean;
  allergy_detail?: string;
  main_problems: readonly string[];
  history?: readonly string[];
  history_other?: string;
}): StoredIntake {
  const problems = new Set(input.main_problems);
  const history = new Set(input.history ?? []);
  return {
    birth_date: input.birth_date,
    has_disability: input.has_disability,
    disability_detail: input.has_disability ? (input.disability_detail ?? "").trim() : "",
    address: input.address.trim(),
    occupation: input.occupation.trim(),
    has_glasses: input.has_glasses,
    gender: input.gender,
    phone_primary: input.phone_primary.trim(),
    phone_secondary: (input.phone_secondary ?? "").trim(),
    has_allergies: input.has_allergies,
    allergy_detail: input.has_allergies ? (input.allergy_detail ?? "").trim() : "",
    problem_poor_vision_far: problems.has("poor_vision_far"),
    problem_poor_vision_near: problems.has("poor_vision_near"),
    problem_blindness: problems.has("blindness"),
    problem_pain: problems.has("pain"),
    history_eye_surgery: history.has("eye_surgery"),
    history_eye_injury: history.has("eye_injury"),
    history_cataracts: history.has("cataracts"),
    history_glaucoma: history.has("glaucoma"),
    history_diabetes: history.has("diabetes"),
    history_high_blood_pressure: history.has("high_blood_pressure"),
    history_other: (input.history_other ?? "").trim(),
  };
}

export function mainProblemsOf(chart: StoredIntake): MainProblem[] {
  return MAIN_PROBLEMS.filter((key) => chart[PROBLEM_FLAGS[key]]);
}

export function historyConditionsOf(chart: StoredIntake): HistoryCondition[] {
  return HISTORY_CONDITIONS.filter((key) => chart[HISTORY_FLAGS[key]]);
}

export function problemLabels(chart: StoredIntake): string[] {
  return MAIN_PROBLEMS.filter((key) => chart[PROBLEM_FLAGS[key]]).map((key) => MAIN_PROBLEM_LABELS[key]);
}

export function historyLabels(chart: StoredIntake): string[] {
  const labels = HISTORY_CONDITIONS.filter((key) => chart[HISTORY_FLAGS[key]]).map((key) => HISTORY_LABELS[key]);
  if (chart.history_other.trim()) labels.push(`Otro: ${chart.history_other.trim()}`);
  return labels;
}
