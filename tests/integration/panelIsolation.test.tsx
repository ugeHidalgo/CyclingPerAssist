import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import type { AxisSelection, ChartPoint, SelectedActivity } from "../../src/domain/activity.ts";
import { listPendingMutations, storePendingMutation } from "../../src/storage/pendingPanelMutations.ts";

vi.mock("../../src/adapters/fitActivity.ts", () => ({ parseFitActivity: vi.fn() }));
vi.mock("../../src/components/GenericDataChart.tsx", async () => {
  const { createElement } = await import("react");
  return {
    GenericDataChart: ({ activity, selection, points }: {
      activity: SelectedActivity; selection: AxisSelection; points: readonly ChartPoint[];
    }) => createElement("div", {
      role: "img", "aria-label": `Speed chart for ${activity.fileName}`,
      "data-selection": JSON.stringify(selection), "data-points": JSON.stringify(points),
    }),
  };
});

const saved = {
  ownerId: "default",
  revision: "3025f311-04d9-4c5d-b58b-5daa1f82a074",
  x: 0, y: 0, width: 300, height: 200,
  horizontalDataField: "distance", verticalDataField: "speed", source: null,
};
const panels = [
  { ...saved, id: "00000000-0000-4000-8000-000000000001", title: "First panel" },
  { ...saved, id: "00000000-0000-4000-8000-000000000002", title: "Second panel" },
];

function activity(fileName: string, value: number, warning = false): SelectedActivity {
  return {
    fileName, startTime: new Date("2024-01-01T00:00:00Z"), startTimeSource: "activity",
    observations: [{ elapsedSeconds: 0, speedMps: value }],
    records: [{ recordIndex: 0, fields: {
      distance: { kind: "number", value, unit: "m" },
      speed: { kind: "number", value, unit: "m/s" },
    } }],
    pauseIntervals: [],
    warnings: warning ? [{ type: "missing-speed", count: 1 }] : [],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function panel(title: string): Promise<HTMLElement> {
  const heading = await screen.findByRole("heading", { name: title });
  const element = heading.closest("section[aria-label='Data Panel']");
  if (!(element instanceof HTMLElement)) throw new Error(`Panel not found: ${title}`);
  return element;
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(parseFitActivity).mockReset();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ initialized: true, panels })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("panel isolation (T006)", () => {
  it("keeps overlapping imports, projections and activity warnings independent", async () => {
    const user = userEvent.setup();
    const first = deferred<SelectedActivity>();
    const second = deferred<SelectedActivity>();
    vi.mocked(parseFitActivity).mockImplementation((name) =>
      name === "first.fit" ? first.promise : second.promise);
    render(<ActivityScreen />);
    const firstPanel = await panel("First panel");
    const secondPanel = await panel("Second panel");
    await user.upload(within(firstPanel).getByLabelText("Activity file"), new File(["FIT"], "first.fit"));
    await user.upload(within(secondPanel).getByLabelText("Activity file"), new File(["FIT"], "second.fit"));
    await waitFor(() => expect(parseFitActivity).toHaveBeenCalledTimes(2));
    await act(async () => { second.resolve(activity("second.fit", 20)); });
    expect(await within(secondPanel).findByRole("img", { name: "Speed chart for second.fit" })).toHaveAttribute(
      "data-points", expect.stringContaining('"value":20'),
    );
    expect(within(firstPanel).queryByRole("img")).not.toBeInTheDocument();
    await act(async () => { first.resolve(activity("first.fit", 10, true)); });
    const chart = await within(firstPanel).findByRole("img", { name: "Speed chart for first.fit" });
    expect(chart).toHaveAttribute("data-points", expect.stringContaining('"value":10'));
    expect(within(firstPanel).getByRole("button", { name: "Activity warnings" })).toBeInTheDocument();
    expect(within(secondPanel).queryByRole("button", { name: "Activity warnings" })).not.toBeInTheDocument();
    expect(within(secondPanel).getByRole("img", { name: "Speed chart for second.fit" }))
      .toHaveAttribute("data-points", expect.stringContaining('"value":20'));
  });

  it("keeps an edited title draft within its own panel", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const firstPanel = await panel("First panel");
    const secondPanel = await panel("Second panel");
    await user.click(within(firstPanel).getByRole("button", { name: "Options" }));
    await user.click(within(firstPanel).getByRole("menuitem", { name: "Edit title" }));
    const input = within(firstPanel).getByRole("textbox", { name: "Data panel title" });
    await user.clear(input);
    await user.type(input, "Draft title");
    expect(within(secondPanel).getByRole("heading", { name: "Second panel" })).toBeInTheDocument();
    expect(within(secondPanel).queryByRole("textbox", { name: "Data panel title" })).not.toBeInTheDocument();
    await user.tab();
    expect(within(firstPanel).getByRole("heading", { name: "Draft title" })).toBeInTheDocument();
  });

  it("shows a missing saved source warning only on its own panel", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      initialized: true,
      panels: [{ ...panels[0], source: { fileName: "missing.fit", handleId: null } }, panels[1]],
    })));
    render(<ActivityScreen />);
    const firstPanel = await panel("First panel");
    const secondPanel = await panel("Second panel");
    expect(await within(firstPanel).findByRole("button", { name: "Activity warnings" })).toBeInTheDocument();
    expect(within(firstPanel).getByRole("tooltip")).toHaveTextContent(/saved activity file is unavailable/i);
    expect(within(secondPanel).queryByRole("button", { name: "Activity warnings" })).not.toBeInTheDocument();
  });

  it("does not apply an import that resolves after its screen is unmounted", async () => {
    const user = userEvent.setup();
    const pending = deferred<SelectedActivity>();
    vi.mocked(parseFitActivity).mockReturnValueOnce(pending.promise);
    const view = render(<ActivityScreen />);
    const firstPanel = await panel("First panel");
    await user.upload(within(firstPanel).getByLabelText("Activity file"), new File(["FIT"], "late.fit"));
    await waitFor(() => expect(parseFitActivity).toHaveBeenCalledTimes(1));
    view.unmount();
    render(<ActivityScreen />);
    const newFirstPanel = await panel("First panel");
    await act(async () => { pending.resolve(activity("late.fit", 99)); });
    expect(within(newFirstPanel).queryByText("late.fit")).not.toBeInTheDocument();
    expect(within(newFirstPanel).queryByRole("img")).not.toBeInTheDocument();
    expect(await panel("Second panel")).toBeInTheDocument();
  });

  it("replays and reconciles a journaled first save before clearing it", async () => {
    const operationId = "c3ee2a3d-7c14-4b48-932e-e4847aa7890c";
    const { id, ownerId, revision, ...request } = panels[0];
    await storePendingMutation({ operationId, panelId: id, method: "PUT", precondition: "*", request });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "PUT"
        ? new Response(null, { status: 204, headers: { "Panel-Revision": revision } })
        : Response.json({ initialized: true, panels: [{ ...request, id, ownerId, revision }] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ActivityScreen />);
    expect(await panel("First panel")).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(new Headers(put?.[1]?.headers).get("Idempotency-Key")).toBe(operationId);
    expect(new Headers(put?.[1]?.headers).get("If-None-Match")).toBe("*");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual(request);
    expect(await listPendingMutations()).toEqual([]);
  });

  it("retains and retries an unconfirmed first save without creating a second default panel", async () => {
    const user = userEvent.setup();
    const operationId = "c3ee2a3d-7c14-4b48-932e-e4847aa7890c";
    const { id, ownerId: _ownerId, revision: _revision, ...request } = panels[0];
    await storePendingMutation({ operationId, panelId: id, method: "PUT", precondition: "*", request });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "PUT"
        ? Response.json({ title: "Unavailable", status: 503 }, { status: 503 })
        : Response.json({ initialized: false, panels: [] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ActivityScreen />);
    const recovered = await panel("First panel");
    expect(screen.getAllByRole("region", { name: "Data Panel" })).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/could not be confirmed/i);
    expect(await listPendingMutations()).toHaveLength(1);
    await user.click(within(recovered).getByRole("button", { name: "Options" }));
    await user.click(within(recovered).getByRole("menuitem", { name: "Save" }));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" });
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(new Headers(puts[1][1]?.headers).get("Idempotency-Key")).toBe(operationId);
    expect(JSON.parse(String(puts[1][1]?.body))).toEqual(request);
  });
});
