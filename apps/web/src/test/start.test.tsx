import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { StartPage } from "../patient/StartPage";
import { COPY } from "@mmi/shared";

describe("patient start", () => {
  it("offers create and return as the patient choices", () => {
    render(
      <MemoryRouter>
        <StartPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("img", { name: "Medical Ministry International" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear un registro" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ya me registré" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acceso del personal" })).toHaveAttribute("href", "/admin");
  });

  it("replaces the form when the browser is offline", () => {
    const online = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(
      <MemoryRouter>
        <StartPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(COPY.patientOffline)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Crear un registro" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acceso del personal" })).toBeInTheDocument();
    if (online) Object.defineProperty(navigator, "onLine", online);
  });
});
