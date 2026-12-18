import { historyLabels, problemLabels, registerSelfArgs, storedIntake } from "@mmi/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IntakeSummary, PersonalFields } from "../ui/intake";

const chartInput = {
  given_names: "María",
  first_surname: "López",
  second_surname: "",
  identifier_value: "1234567",
  identifier_complement: "",
  email: "",
  birth_date: "1962-03-14",
  has_disability: false,
  disability_detail: "",
  address: "Calle 1",
  occupation: "Comerciante",
  has_glasses: true,
  gender: "F" as const,
  phone_primary: "70000000",
  phone_secondary: "",
  has_allergies: true,
  allergy_detail: "Penicilina",
  main_problems: ["poor_vision_far", "pain"],
  history: ["diabetes"],
  history_other: "Migraña",
  service_date: "2026-12-20",
  idempotency_key: "8d8a5c3e-1b7a-4e2d-9c4a-6f0b1d2e3a4c",
};

describe("pre-registration chart", () => {
  it("accepts the patient questions and rejects a future birth date or a missing problem", () => {
    expect(registerSelfArgs.safeParse(chartInput).success).toBe(true);
    expect(registerSelfArgs.safeParse({ ...chartInput, identifier_value: "" }).success).toBe(true);
    expect(registerSelfArgs.safeParse({ ...chartInput, birth_date: "2999-01-01" }).success).toBe(false);
    expect(registerSelfArgs.safeParse({ ...chartInput, main_problems: [] }).success).toBe(false);
    expect(registerSelfArgs.safeParse({ ...chartInput, has_allergies: true, allergy_detail: "" }).success).toBe(false);
  });

  it("stores the checked problems and history as flags", () => {
    const stored = storedIntake(chartInput);
    expect(stored.problem_poor_vision_far).toBe(true);
    expect(stored.problem_pain).toBe(true);
    expect(stored.problem_blindness).toBe(false);
    expect(stored.history_diabetes).toBe(true);
    expect(stored.history_glaucoma).toBe(false);
    expect(stored.has_glasses).toBe(true);
    expect(stored.allergy_detail).toBe("Penicilina");
    expect(problemLabels(stored)).toEqual(["Visión pobre de lejos", "Dolor"]);
    expect(historyLabels(stored)).toEqual(["Diabetes", "Otro: Migraña"]);
  });

  it("shows the answers a doctor will read", () => {
    render(<IntakeSummary chart={storedIntake(chartInput)} />);
    expect(screen.getByText("Ficha de pre-registro")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Datos personales" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Datos médicos" })).toBeInTheDocument();
    expect(screen.queryByText("Discapacidad")).not.toBeInTheDocument();
    expect(screen.getByText("Femenino")).toBeInTheDocument();
    expect(screen.getByText("Lentes")).toBeInTheDocument();
    expect(screen.getByText("Sí. Penicilina")).toBeInTheDocument();
    expect(screen.getByText("Visión pobre de lejos, Dolor")).toBeInTheDocument();
    expect(screen.getByText("Diabetes, Otro: Migraña")).toBeInTheDocument();
  });

  it("hides the cédula fields when the person has none", () => {
    render(<PersonalFields cedulaMode="hidden" />);
    expect(screen.queryByLabelText("Cédula de identidad")).not.toBeInTheDocument();
  });
});
