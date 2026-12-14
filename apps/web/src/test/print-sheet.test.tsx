import { COPY, formatSecretCode } from "@mmi/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintSheet } from "../ui/PrintSheet";

const shared = {
  patientName: "María López",
  cedula: "1234567",
  serviceDate: "2026-12-15",
};

describe("print sheets", () => {
  it("prints an arrival sheet with the ticket and without the code", () => {
    render(<PrintSheet {...shared} variant="arrival" ticketNumber={14} secretCode="4K7MQ29P3" />);
    expect(screen.getByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.getByText("Cédula: 1234567")).toBeInTheDocument();
    expect(screen.getByText(/15 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText("Número: 14")).toBeInTheDocument();
    expect(screen.queryByText(formatSecretCode("4K7MQ29P3"))).not.toBeInTheDocument();
    expect(screen.getByText(COPY.staffWillSearch)).toBeInTheDocument();
  });

  it("prints a registration sheet with the grouped code", () => {
    render(<PrintSheet {...shared} variant="registration" ticketNumber={14} secretCode="4K7MQ29P3" />);
    expect(screen.getByText("Número: 14")).toBeInTheDocument();
    expect(screen.getByText("4K7-MQ2-9P3")).toBeInTheDocument();
    expect(screen.getByText(COPY.takePhoto)).toBeInTheDocument();
  });

  it("prints a provisional sheet without a number or code", () => {
    render(<PrintSheet {...shared} variant="provisional" />);
    expect(screen.getByText(COPY.provisionalLine)).toBeInTheDocument();
    expect(screen.queryByText(/Número:/)).not.toBeInTheDocument();
    expect(screen.queryByText("4K7-MQ2-9P3")).not.toBeInTheDocument();
  });
});
