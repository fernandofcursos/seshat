import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { WeekChart } from "./week-chart";

describe("WeekChart", () => {
  it("WeekChart descreve os valores", () => {
    render(<WeekChart valores={[2,4,3,6,3]} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Ocorrências por dia: Seg 2, Ter 4, Qua 3, Qui 6, Sex 3");
    expect(screen.getByText("6")).toBeInTheDocument();
  });
});
