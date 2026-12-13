import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import {
  EstimatedDeliveryWithHistory,
  DeliveredOnWithDrift,
} from "./DriftIndicator";

afterEach(() => {
  cleanup();
});

// Dates are far in the future so "now" never makes an estimate overdue, and
// they are set at midday UTC so they fall on the same calendar day everywhere.
const day = (d) => `2099-12-${d}T12:00:00.000Z`;

describe("estimate drift trail", () => {
  it("shows the original date under a rescheduled estimate", () => {
    render(
      <EstimatedDeliveryWithHistory
        shipment={{
          estimatedDeliveryDate: day("11"),
          estimatedDeliveryHistory: [{ date: day("09") }],
        }}
      />,
    );
    expect(screen.getByText("Dec 11")).toBeInTheDocument();
    expect(screen.getByText("was Dec 9")).toBeInTheDocument();
  });

  it("shows nothing extra when the estimate never moved", () => {
    render(
      <EstimatedDeliveryWithHistory
        shipment={{ estimatedDeliveryDate: day("11") }}
      />,
    );
    expect(screen.getByText("Dec 11")).toBeInTheDocument();
    expect(screen.queryByText(/^was /)).toBeNull();
  });

  it("shows nothing extra when the estimate moved and came back", () => {
    render(
      <EstimatedDeliveryWithHistory
        shipment={{
          estimatedDeliveryDate: day("09"),
          estimatedDeliveryHistory: [{ date: day("09") }, { date: day("11") }],
        }}
      />,
    );
    expect(screen.queryByText(/^was /)).toBeNull();
  });
});

describe("delivered drift trail", () => {
  it("shows the original date under a late delivery", () => {
    render(
      <DeliveredOnWithDrift
        shipment={{
          actualDeliveryDate: day("12"),
          estimatedDeliveryDate: day("12"),
          estimatedDeliveryHistory: [{ date: day("09") }],
        }}
      />,
    );
    expect(screen.getByText("Dec 12")).toBeInTheDocument();
    expect(screen.getByText("was Dec 9")).toBeInTheDocument();
  });
});
