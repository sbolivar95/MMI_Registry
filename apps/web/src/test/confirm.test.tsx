import { COPY } from "@mmi/shared";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ConfirmPage } from "../patient/ConfirmPage";

describe("patient confirmation", () => {
  it("shows the grouped code and the day", () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/confirmacion",
            state: {
              service_date: "2026-12-15",
              secret_code: "482193",
              given_names: "María",
            },
          },
        ]}
      >
        <Routes>
          <Route path="/confirmacion" element={<ConfirmPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "María, su registro está listo" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Medical Ministry International" })).toBeInTheDocument();
    expect(screen.getByText("Lo esperamos el")).toBeInTheDocument();
    expect(screen.getByText(/martes, 15 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText("482-193")).toBeInTheDocument();
    expect(screen.queryByText(/Número/)).not.toBeInTheDocument();
    expect(screen.queryByText("A-001")).not.toBeInTheDocument();
    expect(screen.getByText(COPY.takePhoto)).toBeInTheDocument();
    expect(screen.queryByText(/copia/)).not.toBeInTheDocument();
    expect(screen.getByText(COPY.keepCode)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar código" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Imprimir esta página" })).not.toBeInTheDocument();
  });

  it("shows the code when no day was chosen", () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/confirmacion",
            state: {
              secret_code: "482193",
              given_names: "María",
            },
          },
        ]}
      >
        <Routes>
          <Route path="/confirmacion" element={<ConfirmPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "María, su registro está listo" })).toBeInTheDocument();
    expect(screen.getByText(COPY.noDayYet)).toBeInTheDocument();
    expect(screen.queryByText("Lo esperamos el")).not.toBeInTheDocument();
    expect(screen.getByText("482-193")).toBeInTheDocument();
  });

  it("shows the event list code above the secret code", () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/confirmacion",
            state: {
              service_date: "2026-12-15",
              secret_code: "482193",
              list_code: "A-001",
              given_names: "María",
            },
          },
        ]}
      >
        <Routes>
          <Route path="/confirmacion" element={<ConfirmPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("A-001")).toBeInTheDocument();
    expect(screen.getByText("482-193")).toBeInTheDocument();
  });
});
