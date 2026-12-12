import { createElement, type ReactNode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import type {
  ActivityObservation,
  SelectedActivity,
} from "../../src/domain/activity.ts";

vi.mock("../../src/adapters/fitActivity.ts", () => ({
  parseFitActivity: vi.fn(),
}));

vi.mock("recharts", () => {
  interface ChartProps {
    children?: ReactNode;
    data?: unknown;
  }
  const chart = ({ children, data }: ChartProps) =>
    createElement("div", {
      "data-testid": "generic-chart-data",
      "data-points": JSON.stringify(data ?? []),
    }, children);
  const decoration = () => createElement("span");

  return {
    CartesianGrid: decoration,
    Line: decoration,
    LineChart: chart,
    ResponsiveContainer: ({ children }: ChartProps) => createElement("div", null, children),
    ScatterChart: chart,
    Tooltip: decoration,
    XAxis: decoration,
    YAxis: decoration,
  };
});

const observations: readonly ActivityObservation[] = [
  {
    recordIndex: 0,
    timestamp: new Date("2024-01-01T00:00:00.000Z"),
    elapsedSeconds: 0,
    distance: 0,
    fields: {
      timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00.000Z") },
      distance: { kind: "number", value: 0, unit: "m" },
      enhanced_speed: { kind: "number", value: 4, unit: "m/s" },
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
  {
    recordIndex: 3,
    timestamp: new Date("2024-01-01T00:00:03.000Z"),
    elapsedSeconds: 3,
    distance: 5,
    fields: {
      timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:03.000Z") },
      distance: { kind: "number", value: 5, unit: "m" },
      enhanced_speed: { kind: "number", value: 7, unit: "m/s" },
    },
    pauseAfterRecord: { startElapsedSeconds: 3, endElapsedSeconds: 4 },
  },
  {
    recordIndex: 4,
    timestamp: new Date("2024-01-01T00:00:04.000Z"),
    elapsedSeconds: 4,
    distance: 7,
    fields: {
      timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:04.000Z") },
      distance: { kind: "number", value: 7, unit: "m" },
      enhanced_speed: { kind: "number", value: 9, unit: "m/s" },
    },
  },
];

const activity: SelectedActivity & { readonly records: readonly ActivityObservation[] } = {
  fileName: "generic-chart.fit",
  startTime: new Date("2024-01-01T00:00:00.000Z"),
  startTimeSource: "activity",
  observations: [
    { elapsedSeconds: 0, speedMps: 4 },
    { elapsedSeconds: 1, speedMps: null },
    { elapsedSeconds: 2, speedMps: 8 },
    { elapsedSeconds: 3, speedMps: 7 },
    { elapsedSeconds: 4, speedMps: 9 },
  ],
  pauseIntervals: [{ startElapsedSeconds: 3, endElapsedSeconds: 4 }],
  warnings: [],
  records: observations,
};

async function openAxisDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Options" }));
  await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
  return screen.findByRole("dialog", { name: "Axis Values" });
}

async function chooseFields(
  user: ReturnType<typeof userEvent.setup>,
  horizontalId: string,
  verticalId: string,
) {
  const dialog = await openAxisDialog(user);
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), horizontalId);
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), verticalId);
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
}

beforeEach(() => {
  vi.mocked(parseFitActivity).mockReset().mockResolvedValue(activity);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: false, panels: [] })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("generic activity chart", () => {
  it("generates a vertical-over-horizontal title only when the axis draft is applied", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      new File(["synthetic FIT"], activity.fileName, { type: "application/octet-stream" }),
    );
    await screen.findByText(activity.fileName, { exact: true });

    const dialog = await openAxisDialog(user);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "distance");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "enhanced_speed");
    expect(screen.queryByRole("heading", { name: "Enhanced Speed / Distance" })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Enhanced Speed / Distance" })).toBeInTheDocument();
  });

  it("applies selected axes, omits incomplete pairs, preserves gaps, and supports the same field on both axes", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      new File(["synthetic FIT"], activity.fileName, { type: "application/octet-stream" }),
    );
    expect(await screen.findByText(activity.fileName, { exact: true })).toBeInTheDocument();
    expect(screen.queryByTestId("generic-chart-data")).not.toBeInTheDocument();

    await chooseFields(user, "distance", "enhanced_speed");
    const firstChart = screen.getByTestId("generic-chart-data");
    const firstChartData = JSON.parse(firstChart.getAttribute("data-points") ?? "null") as Array<{
      sourceRecordIndex: number | null;
      [key: string]: unknown;
    }>;
    expect(firstChartData.filter((point) => point.sourceRecordIndex !== null)).toMatchObject([
      {
        horizontalValue: { kind: "number", value: 0, unit: "m" },
        verticalValue: { kind: "number", value: 4, unit: "m/s" },
        sourceRecordIndex: 0,
        gapBefore: false,
      },
      {
        horizontalValue: { kind: "number", value: 10, unit: "m" },
        verticalValue: { kind: "number", value: 8, unit: "m/s" },
        sourceRecordIndex: 2,
        gapBefore: true,
      },
      {
        horizontalValue: { kind: "number", value: 5, unit: "m" },
        verticalValue: { kind: "number", value: 7, unit: "m/s" },
        sourceRecordIndex: 3,
        gapBefore: false,
      },
      {
        horizontalValue: { kind: "number", value: 7, unit: "m" },
        verticalValue: { kind: "number", value: 9, unit: "m/s" },
        sourceRecordIndex: 4,
        gapBefore: true,
      },
    ]);
    expect(firstChartData.filter((point) => point.sourceRecordIndex === null)).toHaveLength(2);

    await chooseFields(user, "distance", "distance");
    const sameFieldChart = screen.getByTestId("generic-chart-data");
    const sameFieldData = JSON.parse(sameFieldChart.getAttribute("data-points") ?? "null") as Array<{
      sourceRecordIndex: number | null;
      [key: string]: unknown;
    }>;
    expect(sameFieldData.filter((point) => point.sourceRecordIndex !== null)).toMatchObject([
      { horizontalValue: { value: 0 }, verticalValue: { value: 0 }, sourceRecordIndex: 0 },
      { horizontalValue: { value: 10 }, verticalValue: { value: 10 }, sourceRecordIndex: 1 },
      { horizontalValue: { value: 10 }, verticalValue: { value: 10 }, sourceRecordIndex: 2 },
      { horizontalValue: { value: 5 }, verticalValue: { value: 5 }, sourceRecordIndex: 3 },
      { horizontalValue: { value: 7 }, verticalValue: { value: 7 }, sourceRecordIndex: 4 },
    ]);
    const appliedData = sameFieldChart.getAttribute("data-points");
    const dialog = await openAxisDialog(user);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "timestamp");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "enhanced_speed");
    expect(screen.getByTestId("generic-chart-data")).toHaveAttribute("data-points", appliedData);
    await user.keyboard("{Escape}");
    expect(screen.getByTestId("generic-chart-data")).toHaveAttribute("data-points", appliedData);

    await openAxisDialog(user);
    const cancelledDialog = screen.getByRole("dialog", { name: "Axis Values" });
    expect(within(cancelledDialog).getByRole("combobox", { name: "Horiz." })).toHaveValue("distance");
    expect(within(cancelledDialog).getByRole("combobox", { name: "Vert." })).toHaveValue("distance");
    await user.keyboard("{Escape}");

    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
  });

  it("warns about a selected field with no usable values and leaves the chart blank", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      new File(["synthetic FIT"], activity.fileName, { type: "application/octet-stream" }),
    );
    await screen.findByText(activity.fileName, { exact: true });

    await chooseFields(user, "distance", "cadence");

    expect(await screen.findByRole("button", { name: "Activity warnings" })).toBeInTheDocument();
    expect(screen.getByRole("tooltip")).toHaveTextContent(/cadence/i);
    expect(screen.queryByTestId("generic-chart-data")).not.toBeInTheDocument();
  });

  it("identifies each unavailable axis, including unsupported component arrays, and clears warnings after reselection", async () => {
    const user = userEvent.setup();
    vi.mocked(parseFitActivity).mockResolvedValue({
      ...activity,
      records: [{
        recordIndex: 0,
        fields: {
          timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00.000Z") },
          distance: { kind: "missing" },
          enhanced_speed: { kind: "number", value: 4, unit: "m/s" },
          left_power_phase: { kind: "component-array", components: { start: { value: 90, unit: "degrees" } } },
        },
      }],
    });
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      new File(["synthetic FIT"], activity.fileName, { type: "application/octet-stream" }),
    );
    await screen.findByText(activity.fileName, { exact: true });

    await chooseFields(user, "distance", "left_power_phase");
    const warning = screen.getByRole("tooltip");
    expect(warning).toHaveTextContent(/no usable data for distance/i);
    expect(warning).toHaveTextContent(/no usable data for left power phase/i);
    expect(screen.queryByTestId("generic-chart-data")).not.toBeInTheDocument();

    await chooseFields(user, "timestamp", "enhanced_speed");
    expect(screen.queryByRole("button", { name: "Activity warnings" })).not.toBeInTheDocument();
    expect(screen.getByTestId("generic-chart-data")).toBeInTheDocument();
  });

  it("keeps the current selection on refresh failure and exposes a retry action", async () => {
    const user = userEvent.setup();
    let failNextRead = false;
    const records = new Proxy([...observations], {
      get(target, property, receiver) {
        if (property === "0" && failNextRead) {
          failNextRead = false;
          throw new Error("Temporary chart projection failure");
        }
        return Reflect.get(target, property, receiver);
      },
    });
    const activityWithTransientFailure = { ...activity, records };
    vi.mocked(parseFitActivity).mockResolvedValue(activityWithTransientFailure);

    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      new File(["synthetic FIT"], activity.fileName, { type: "application/octet-stream" }),
    );
    await screen.findByText(activity.fileName, { exact: true });

    await chooseFields(user, "distance", "enhanced_speed");
    const previousChartData = screen.getByTestId("generic-chart-data").getAttribute("data-points");
    failNextRead = true;

    await openAxisDialog(user);
    const dialog = screen.getByRole("dialog", { name: "Axis Values" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "timestamp");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "distance");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/temporary chart projection failure/i);
    expect(within(dialog).getByRole("button", { name: "Retry chart refresh" })).toBeEnabled();
    expect(screen.getByTestId("generic-chart-data")).toHaveAttribute("data-points", previousChartData);

    await user.click(within(dialog).getByRole("button", { name: "Retry chart refresh" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
    expect(screen.getByTestId("generic-chart-data")).not.toHaveAttribute("data-points", previousChartData);
  });
});
