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
  it("prints an arrival sheet without a queue number or the code", () => {
    render(<PrintSheet {...shared} variant="arrival" secretCode="482193" />);
    expect(screen.getByRole("heading", { name: "María López" })).toBeInTheDocument();
    expect(screen.getByText("Cédula: 1234567")).toBeInTheDocument();
    expect(screen.getByText(/martes, 15 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/Número/)).not.toBeInTheDocument();
    expect(screen.queryByText(formatSecretCode("482193"))).not.toBeInTheDocument();
    expect(screen.queryByText(COPY.staffWillSearch)).not.toBeInTheDocument();
  });

  it("can keep visit dates off the screen copy of an arrival sheet", () => {
    render(<PrintSheet {...shared} variant="arrival" hideVisitOnScreen />);
    expect(screen.getByText(/martes, 15 de diciembre de 2026/).closest(".print-only")).toBeTruthy();
  });

  it("prints a registration sheet with the grouped code", () => {
    render(<PrintSheet {...shared} variant="registration" secretCode="482193" listCode="A-001" />);
    expect(screen.queryByText(/Número/)).not.toBeInTheDocument();
    expect(screen.getByText(`${COPY.listCode}: A-001`)).toBeInTheDocument();
    expect(screen.getByText("482-193")).toBeInTheDocument();
    expect(screen.getByText(COPY.takePhoto)).toBeInTheDocument();
  });

  it("prints the later cupo on an arrival sheet", () => {
    render(
      <PrintSheet
        {...shared}
        variant="arrival"
        nextServiceDate="2026-12-22"
        visitReason="Control postoperatorio"
      />,
    );
    expect(screen.getByText(/Siguiente cita: martes, 22 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(`${COPY.visitReason}: Control postoperatorio`)).toBeInTheDocument();
    expect(screen.queryByText(formatSecretCode("482193"))).not.toBeInTheDocument();
  });

  it("prints a provisional sheet without a number or code", () => {
    render(<PrintSheet {...shared} variant="provisional" />);
    expect(screen.getByText(COPY.provisionalLine)).toBeInTheDocument();
    expect(screen.queryByText(/Número:/)).not.toBeInTheDocument();
    expect(screen.queryByText("482-193")).not.toBeInTheDocument();
  });
});
