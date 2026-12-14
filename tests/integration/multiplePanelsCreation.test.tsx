import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import type { AxisSelection, SelectedActivity } from "../../src/domain/activity.ts";

vi.mock("../../src/adapters/fitActivity.ts", () => ({ parseFitActivity: vi.fn() }));
vi.mock("../../src/components/GenericDataChart.tsx", async () => {
  const { createElement } = await import("react");
  return {
    GenericDataChart: ({ activity, selection }: { activity: SelectedActivity; selection: AxisSelection }) =>
      createElement("div", {
        role: "img", "aria-label": `Chart for ${activity.fileName}`,
        "data-selection": JSON.stringify(selection),
      }),
  };
});

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly isPrimary: boolean;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.isPrimary = init.isPrimary ?? true;
  }
}

function geometry(panel: HTMLElement) {
  return {
    left: panel.style.left, top: panel.style.top,
    width: panel.style.width, height: panel.style.height,
  };
}

async function addPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("menuitem", { name: /^Data Panel$/ }));
  await user.click(screen.getByRole("menuitem", { name: /^Add$/ }));
}

function pointerDrag(panel: HTMLElement, target: Element, x: number, y: number, dx: number, dy: number) {
  Object.defineProperty(panel, "setPointerCapture", { configurable: true, value: vi.fn() });
  const event = { pointerId: 1, isPrimary: true, button: 0 };
  fireEvent.pointerDown(target, { ...event, clientX: x, clientY: y });
  fireEvent.pointerMove(panel, { ...event, clientX: x + dx, clientY: y + dy });
  fireEvent.pointerUp(panel, { ...event, clientX: x + dx, clientY: y + dy });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: true, panels: [] })));
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal("innerWidth", 900);
  vi.stubGlobal("innerHeight", 700);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("data-area")) return new DOMRect(2, 32, 896, 666);
    if (this.classList.contains("data-panel")) {
      return new DOMRect(
        2 + parseFloat(this.style.left), 32 + parseFloat(this.style.top),
        parseFloat(this.style.width), parseFloat(this.style.height),
      );
    }
    return new DOMRect();
  });
  vi.mocked(parseFitActivity).mockReset();
  vi.mocked(parseFitActivity).mockImplementation(async (fileName) => ({
    fileName,
    startTime: new Date("2024-01-01T00:00:00Z"),
    startTimeSource: "activity",
    observations: [{ elapsedSeconds: 0, speedMps: 4 }],
    records: [{ recordIndex: 0, fields: {
      distance: { kind: "number", value: 10, unit: "m" },
      speed: { kind: "number", value: 4, unit: "m/s" },
    } }],
    pauseIntervals: [], warnings: [],
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("adding and arranging independent panels (T019)", () => {
  it("adds empty panels and keeps source, axes, chart and title changes in their own panel", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("menubar", { name: "Area Data Title" });
    await addPanel(user);
    await addPanel(user);
    const [first, second] = screen.getAllByRole("region", { name: "Data Panel" });
    expect(screen.getAllByRole("region", { name: "Data Panel" })).toHaveLength(2);
    for (const panel of [first, second]) {
      expect(within(panel).queryByRole("heading")).not.toBeInTheDocument();
      expect(within(panel).getByText("No file selected")).toBeInTheDocument();
      expect(within(panel).queryByRole("img")).not.toBeInTheDocument();
    }
    const secondGeometry = geometry(second);
    await user.upload(within(first).getByLabelText("Activity file"), new File(["FIT"], "first.fit"));
    await within(first).findByText("first.fit", { exact: true });
    await waitFor(() => expect(within(first).queryByText("Validating activity file...")).not.toBeInTheDocument());
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Axis Values" }));
    const dialog = screen.getByRole("dialog", { name: "Axis Values" });
    expect(within(dialog).getByRole("combobox", { name: "Horiz." })).toHaveValue("");
    expect(within(dialog).getByRole("combobox", { name: "Vert." })).toHaveValue("");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "distance");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "speed");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    const chart = await within(first).findByRole("img", { name: "Chart for first.fit" });
    expect(chart).toHaveAttribute("data-selection", JSON.stringify({
      horizontalDataField: "distance", verticalDataField: "speed",
    }));
    expect(within(second).getByText("No file selected")).toBeInTheDocument();
    expect(within(second).queryByRole("img")).not.toBeInTheDocument();
    await user.click(within(second).getByRole("button", { name: "Options" }));
    expect(within(second).getByRole("menuitem", { name: "Axis Values" })).toBeDisabled();
    await user.click(within(second).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(second).getByRole("textbox", { name: "Data panel title" }), "Other panel");
    await user.keyboard("{Enter}");
    expect(within(second).getByRole("heading", { name: "Other panel" })).toBeInTheDocument();
    expect(within(first).queryByRole("heading", { name: "Other panel" })).not.toBeInTheDocument();
    expect(within(first).getByRole("img", { name: "Chart for first.fit" })).toBeInTheDocument();
    expect(geometry(second)).toEqual(secondGeometry);
    await user.upload(within(second).getByLabelText("Activity file"), new File(["FIT"], "second.fit"));
    await within(second).findByText("second.fit", { exact: true });
    await waitFor(() => expect(within(second).queryByText("Validating activity file...")).not.toBeInTheDocument());
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Axis Values" }));
    const secondDialog = screen.getByRole("dialog", { name: "Axis Values" });
    expect(within(secondDialog).getByRole("combobox", { name: "Horiz." })).toHaveValue("");
    expect(within(secondDialog).getByRole("combobox", { name: "Vert." })).toHaveValue("");
    await user.selectOptions(within(secondDialog).getByRole("combobox", { name: "Horiz." }), "distance");
    await user.selectOptions(within(secondDialog).getByRole("combobox", { name: "Vert." }), "distance");
    await user.click(within(secondDialog).getByRole("button", { name: "Save" }));
    expect(await within(second).findByRole("img", { name: "Chart for second.fit" })).toHaveAttribute(
      "data-selection", JSON.stringify({ horizontalDataField: "distance", verticalDataField: "distance" }),
    );
    expect(within(first).getByRole("img", { name: "Chart for first.fit" })).toHaveAttribute(
      "data-selection", JSON.stringify({ horizontalDataField: "distance", verticalDataField: "speed" }),
    );
  });

  it("moves and resizes either panel without changing its neighbor", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("menubar", { name: "Area Data Title" });
    await addPanel(user);
    await addPanel(user);
    const [first, second] = screen.getAllByRole("region", { name: "Data Panel" });
    const firstInitial = geometry(first);
    const secondInitial = geometry(second);
    const secondBounds = second.getBoundingClientRect();
    const title = second.querySelector(".data-panel__title");
    if (!title) throw new Error("Missing panel title");
    pointerDrag(second, title, secondBounds.left + 20, secondBounds.top + 10, 100, 60);
    await waitFor(() => expect(geometry(second)).toMatchObject({
      left: `${parseFloat(secondInitial.left) + 100}px`,
      top: `${parseFloat(secondInitial.top) + 60}px`,
    }));
    expect(geometry(first)).toEqual(firstInitial);
    const firstBounds = first.getBoundingClientRect();
    pointerDrag(first, first, firstBounds.right - 1, firstBounds.bottom - 1, 50, 40);
    await waitFor(() => expect(geometry(first)).toMatchObject({
      width: `${parseFloat(firstInitial.width) + 50}px`,
      height: `${parseFloat(firstInitial.height) + 40}px`,
    }));
    expect(geometry(second)).toMatchObject({
      left: `${parseFloat(secondInitial.left) + 100}px`,
      top: `${parseFloat(secondInitial.top) + 60}px`,
      width: secondInitial.width, height: secondInitial.height,
    });
  });

  it("keeps a neighboring restored panel unchanged during pointer movement and resize", async () => {
    const saved = {
      ownerId: "default", revision: "3025f311-04d9-4c5d-b58b-5daa1f82a074",
      x: 100, y: 100, width: 300, height: 200,
      horizontalDataField: null, verticalDataField: null, source: null,
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      initialized: true,
      panels: [
        { ...saved, id: "00000000-0000-4000-8000-000000000001", title: "First" },
        { ...saved, id: "00000000-0000-4000-8000-000000000002", title: "Second" },
      ],
    })));
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Second" });
    const [first, second] = screen.getAllByRole("region", { name: "Data Panel" });
    const unchanged = geometry(second);
    const title = first.querySelector(".data-panel__title");
    if (!title) throw new Error("Missing panel title");
    const initial = first.getBoundingClientRect();
    pointerDrag(first, title, initial.left + 20, initial.top + 10, 70, 50);
    await waitFor(() => expect(geometry(first)).toMatchObject({ left: "170px", top: "150px" }));
    expect(geometry(second)).toEqual(unchanged);
    const moved = first.getBoundingClientRect();
    pointerDrag(first, first, moved.right - 1, moved.bottom - 1, 50, 40);
    await waitFor(() => expect(geometry(first)).toMatchObject({ width: "350px", height: "240px" }));
    expect(geometry(second)).toEqual(unchanged);
  });

  it("saves an added panel without changing a dirty first-use panel", async () => {
    const user = userEvent.setup();
    const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";
    let committed: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") {
        committed = {
          ...JSON.parse(String(init.body)),
          id: String(input).split("/").at(-1), ownerId: "default", revision,
        };
        return new Response(null, { status: 204, headers: { "Panel-Revision": revision } });
      }
      return Response.json({ initialized: committed !== null, panels: committed ? [committed] : [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ActivityScreen />);
    const first = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(first).getByRole("textbox", { name: "Data panel title" }), "First draft");
    await user.keyboard("{Enter}");
    const firstGeometry = geometry(first);
    await addPanel(user);
    const panels = screen.getAllByRole("region", { name: "Data Panel" });
    expect(panels).toHaveLength(2);
    const second = panels[1];
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
    expect(geometry(first)).toEqual(firstGeometry);
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(second).getByRole("textbox", { name: "Data panel title" }), "Second saved");
    await user.keyboard("{Enter}");
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" }))
      .getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save panel setup" })).not.toBeInTheDocument());
    const writes = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0][1]?.body))).toMatchObject({ title: "Second saved" });
    expect(within(first).getByRole("heading", { name: "First draft" })).toBeInTheDocument();
    expect(geometry(first)).toEqual(firstGeometry);
    const beforeUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(true);
  });
});
