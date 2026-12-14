import { COPY, emailCopySent } from "@mmi/shared";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ConfirmPage } from "../patient/ConfirmPage";

describe("patient confirmation", () => {
  it("shows the grouped code, ticket, and email copy", () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/confirmacion",
            state: {
              service_date: "2026-12-15",
              ticket_number: 14,
              secret_code: "4K7MQ29P3",
              email: "maria@example.com",
            },
          },
        ]}
      >
        <Routes>
          <Route path="/confirmacion" element={<ConfirmPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("4K7-MQ2-9P3")).toBeInTheDocument();
    expect(screen.getByText("Número: 14")).toBeInTheDocument();
    expect(screen.getByText(COPY.takePhoto)).toBeInTheDocument();
    expect(screen.getByText(emailCopySent("maria@example.com"))).toBeInTheDocument();
    expect(screen.getByText(COPY.keepCode)).toBeInTheDocument();
  });
});
