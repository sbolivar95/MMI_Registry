import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DayPicker } from "../ui/DayPicker";

const fullDay = { service_date: "2026-12-22", remaining: 0 };
const openDay = { service_date: "2026-12-23", remaining: 4 };

describe("DayPicker", () => {
  it("hides a full day on the patient site", () => {
    render(<DayPicker days={[fullDay]} value="" onChange={() => undefined} />);
    expect(screen.getByText("No hay días con lugares en este momento.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("lets staff pick a day whose online cupo is full", () => {
    render(
      <DayPicker days={[fullDay, openDay]} value="" onChange={() => undefined} allowOverCapacity />,
    );
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByText("Cupo en línea completo.")).toBeInTheDocument();
    expect(screen.getByText("Quedan 4 lugares.")).toBeInTheDocument();
  });

  it("lets the desk leave the visit day for later", () => {
    render(<DayPicker days={[openDay]} value="" onChange={() => undefined} optional />);
    expect(screen.getByRole("radio", { name: "Todavía no hay día" })).toBeChecked();
    expect(screen.getByText("Puede guardar el registro y asignar el día después.")).toBeInTheDocument();
  });
});
