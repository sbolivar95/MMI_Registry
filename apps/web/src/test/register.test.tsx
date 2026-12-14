import { render, screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterPage } from "../patient/RegisterPage";

vi.mock("../lib/rpc", () => ({
  callRpc: vi.fn(async () => []),
  RpcError: class RpcError extends Error {},
}));

vi.mock("../lib/supabase", () => ({
  isConfigured: true,
}));

describe("patient register", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("shows field errors and a summary when identity is missing", () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Elegir este día" }));
    expect(screen.getAllByText("Escriba los nombres.").length).toBeGreaterThan(1);
    expect(screen.getByText("Revise estos datos:")).toBeInTheDocument();
    expect(screen.getAllByText("Elija un día con lugares.").length).toBeGreaterThan(1);
  });
});
