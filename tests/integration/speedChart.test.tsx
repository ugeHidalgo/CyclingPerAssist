import { createElement, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SelectedActivity } from "../../src/domain/activity.ts";
import { GenericDataChart } from "../../src/components/GenericDataChart.tsx";

vi.mock("recharts", async () => {
  type AxisLabel = string | { value: string };
  type AxisProps = {
    label?: AxisLabel;
    type?: string;
    dataKey?: string;
  };

  const labelText = (label?: AxisLabel) =>
    typeof label === "string" ? label : label?.value;

  return {
    ResponsiveContainer: ({ children }: { children?: ReactNode }) =>
      createElement("div", null, children),
    LineChart: ({
      children,
      data,
    }: {
      children?: ReactNode;
      data: Array<Record<string, unknown>>;
    }) =>
      createElement(
        "div",
        { "data-testid": "chart-data", "data-points": JSON.stringify(data) },
        children,
      ),
    XAxis: ({ label, type, dataKey }: AxisProps) =>
      createElement(
        "span",
        { "data-testid": "horizontal-axis", "data-type": type, "data-key": dataKey },
        labelText(label),
      ),
    YAxis: ({ label, dataKey }: AxisProps) =>
      createElement("span", { "data-testid": "vertical-axis", "data-key": dataKey }, labelText(label)),
    Line: ({
      connectNulls,
      dataKey,
      dot,
    }: {
      connectNulls?: boolean;
      dataKey: string;
      dot?: boolean;
    }) =>
      createElement("span", {
        "data-testid": "generic-line",
        "data-connect-nulls": String(connectNulls),
        "data-dot": String(dot),
        "data-key": dataKey,
      }),
    CartesianGrid: () => createElement("span"),
    Tooltip: () => createElement("span"),
  };
});

afterEach(cleanup);

const activity: SelectedActivity = {
  fileName: "known-domain-fixture.fit",
  startTime: new Date("2024-01-01T00:00:00.000Z"),
  startTimeSource: "activity",
  observations: [
    { elapsedSeconds: 0, speedMps: 0 },
    { elapsedSeconds: 60, speedMps: 3 },
    { elapsedSeconds: 120, speedMps: null },
    { elapsedSeconds: 240, speedMps: 4 },
    { elapsedSeconds: 420, speedMps: 6 },
  ],
  records: [
    {
      recordIndex: 0,
      timestamp: new Date("2024-01-01T00:00:00.000Z"),
      elapsedSeconds: 0,
      distance: 0,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00.000Z") },
        distance: { kind: "number", value: 0, unit: "m" },
        enhanced_speed: { kind: "number", value: 0, unit: "m/s" },
      },
    },
    {
      recordIndex: 1,
      timestamp: new Date("2024-01-01T00:00:01.000Z"),
      elapsedSeconds: 1,
      distance: 10,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:01.000Z") },
        distance: { kind: "number", value: 10, unit: "m" },
        enhanced_speed: { kind: "missing" },
      },
    },
    {
      recordIndex: 2,
      timestamp: new Date("2024-01-01T00:00:02.000Z"),
      elapsedSeconds: 2,
      distance: 10,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:02.000Z") },
        distance: { kind: "number", value: 10, unit: "m" },
        enhanced_speed: { kind: "number", value: 8, unit: "m/s" },
      },
    },
  ],
  pauseIntervals: [{ startElapsedSeconds: 300, endElapsedSeconds: 360 }],
  warnings: [{ type: "missing-speed", count: 1 }],
};

describe("generic chart contract", () => {
  it("plots selected generic fields with units and disconnected gaps", () => {
    render(
      <GenericDataChart
        activity={activity}
        selection={{ horizontalDataField: "distance", verticalDataField: "enhanced_speed" }}
      />,
    );

    expect(screen.getByTestId("horizontal-axis")).toHaveAttribute(
      "data-type",
      "number",
    );
    expect(screen.getByText("Distance (m)")).toBeVisible();
    expect(screen.getByText("Enhanced Speed (m/s)")).toBeVisible();
    expect(screen.getByTestId("generic-line")).toHaveAttribute(
      "data-connect-nulls",
      "false",
    );
    expect(screen.getByTestId("generic-line")).toHaveAttribute(
      "data-key",
      "verticalScalar",
    );
    expect(screen.getByTestId("generic-line")).toHaveAttribute("data-dot", "false");
    const chartPoints = screen
      .getByTestId("chart-data")
      .getAttribute("data-points");
    expect(chartPoints).not.toBeNull();
    const data = JSON.parse(chartPoints ?? "null") as Array<Record<string, unknown>>;
    expect(data.map((point) => point.sourceRecordIndex)).toEqual([0, null, 2]);
    expect(data[0]).toMatchObject({ horizontalScalar: 0, verticalScalar: 0 });
    expect(data[1]).toMatchObject({ horizontalScalar: null, verticalScalar: null });
    expect(data[2]).toMatchObject({ horizontalScalar: 10, verticalScalar: 8 });
  });

  it("labels the raw timestamp axis rather than derived elapsed time", () => {
    render(
      <GenericDataChart
        activity={activity}
        selection={{ horizontalDataField: "timestamp", verticalDataField: "enhanced_speed" }}
      />,
    );

    expect(screen.getByText("Record timestamp (raw)")).toBeVisible();
    expect(screen.getByTestId("horizontal-axis")).toHaveAttribute("data-type", "number");
    const data = JSON.parse(screen.getByTestId("chart-data").getAttribute("data-points") ?? "null") as Array<Record<string, unknown>>;
    expect(data[0].horizontalScalar).toBe(new Date("2024-01-01T00:00:00.000Z").getTime());
  });
});
