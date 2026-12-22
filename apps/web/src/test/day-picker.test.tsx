import { COPY } from "@mmi/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DayPicker } from "../ui/DayPicker";
import { formatCivilDate } from "../lib/format";

const fullDay = { service_date: "2026-12-22", remaining: 0 };
const openDay = { service_date: "2026-12-23", remaining: 4 };

describe("DayPicker", () => {
  it("hides a full day on the patient site", () => {
    render(<DayPicker days={[fullDay]} value="" onChange={() => undefined} />);
    expect(screen.getByText("No hay días con lugares en este momento.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.openDays })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("lets staff pick a day whose online cupo is full", () => {
    render(
      <DayPicker days={[fullDay, openDay]} value="" onChange={() => undefined} allowOverCapacity />,
    );
    expect(screen.getByText(COPY.chooseDay)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.openDays }));
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByText("Cupo en línea completo.")).toBeInTheDocument();
    expect(screen.getByText("Quedan 4 lugares.")).toBeInTheDocument();
  });

  it("lets the desk leave the visit day for later", () => {
    render(<DayPicker days={[openDay]} value="" onChange={() => undefined} optional />);
    expect(screen.getByText(COPY.noDayYet)).toBeInTheDocument();
    expect(screen.getByText(COPY.dayOptionalHint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.openDays }));
    expect(screen.getByRole("radio", { name: COPY.noDayYet })).toBeChecked();
  });

  it("shows the chosen day after picking one in the dialog", () => {
    const onChange = (date: string) => {
      rerender(<DayPicker days={[openDay]} value={date} onChange={onChange} optional />);
    };
    const { rerender } = render(
      <DayPicker days={[openDay]} value="" onChange={onChange} optional />,
    );
    fireEvent.click(screen.getByRole("button", { name: COPY.openDays }));
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(formatCivilDate(openDay.service_date)) }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(formatCivilDate(openDay.service_date))).toBeInTheDocument();
  });
});
