import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import type { AxisSelection, ChartPoint, SelectedActivity } from "../../src/domain/activity.ts";
import {
  createActivityHandleId, getActivityFileHandle, storeActivityFileHandle, supportsPersistentActivityFileHandles,
} from "../../src/storage/activityFileHandles.ts";
import { storePendingMutation } from "../../src/storage/pendingPanelMutations.ts";

vi.mock("../../src/adapters/fitActivity.ts", () => ({ parseFitActivity: vi.fn() }));
vi.mock("../../src/storage/activityFileHandles.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/storage/activityFileHandles.ts")>(),
  supportsPersistentActivityFileHandles: vi.fn(),
  getActivityFileHandle: vi.fn(),
  storeActivityFileHandle: vi.fn(),
  createActivityHandleId: vi.fn(() => "d30a23ec-98fd-4a0a-bd9a-78b327702a70"),
}));
vi.mock("../../src/components/GenericDataChart.tsx", async () => {
  const { createElement } = await import("react");
  return {
    GenericDataChart: ({ activity, selection, points }: {
      activity: SelectedActivity; selection: AxisSelection; points?: readonly ChartPoint[];
    }) => createElement("div", {
      role: "img",
      "aria-label": `Speed chart for ${activity.fileName}`,
      "data-selection": JSON.stringify(selection),
      "data-points": JSON.stringify(points),
    }),
  };
});

const endpoint = "/api/v1/panel-setups";
const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";
const nextRevision = "7e324a4a-0a17-4dcf-b74e-1e4ce27ae48c";
const saved = {
  id: "eb31099b-1c01-4739-8414-371166d52a48",
  ownerId: "default",
  title: "Saved ride",
  x: 0, y: 20, width: 500, height: 260,
  horizontalDataField: null,
  verticalDataField: null,
  source: { fileName: "authorized-activity.fit", handleId: "d30a23ec-98fd-4a0a-bd9a-78b327702a70" },
};
const configured = {
  ...saved,
  horizontalDataField: "distance",
  verticalDataField: "enhanced_speed",
};

function collection(panel: object | null, panelRevision = revision): Response {
  return Response.json({
    initialized: panel !== null,
    panels: panel === null ? [] : [{ ...panel, revision: panelRevision }],
  });
}

function savedResponse(): Response {
  return new Response(null, { status: 204, headers: { "Panel-Revision": nextRevision } });
}

function genericActivity(fileName: string, missing?: "distance" | "enhanced_speed"): SelectedActivity {
  return {
    fileName,
    startTime: new Date("2024-01-01T00:00:00Z"),
    startTimeSource: "activity",
    observations: [{ elapsedSeconds: 0, speedMps: 4 }],
    records: [{
      recordIndex: 0,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00Z") },
        distance: missing === "distance" ? { kind: "missing" } : { kind: "number", value: 10, unit: "m" },
        enhanced_speed: missing === "enhanced_speed"
          ? { kind: "missing" } : { kind: "number", value: 4, unit: "m/s" },
      },
    }],
    pauseIntervals: [],
    warnings: [],
  };
}

function expectConfiguredChart(fileName: string) {
  const chart = screen.getByRole("img", { name: `Speed chart for ${fileName}` });
  expect(JSON.parse(chart.getAttribute("data-selection") ?? "null")).toEqual({
    horizontalDataField: "distance", verticalDataField: "enhanced_speed",
  });
  expect(JSON.parse(chart.getAttribute("data-points") ?? "null")).toMatchObject([{
    horizontalValue: { kind: "number", value: 10, unit: "m" },
    verticalValue: { kind: "number", value: 4, unit: "m/s" },
  }]);
}
const fetchMock = vi.fn<typeof fetch>();
const getFile = vi.fn<() => Promise<File>>();
const queryPermission = vi.fn<() => Promise<PermissionState>>();
const requestPermission = vi.fn<() => Promise<PermissionState>>();

function handle(): FileSystemFileHandle & {
  queryPermission: typeof queryPermission;
  requestPermission: typeof requestPermission;
} {
  return {
    kind: "file", name: saved.source.fileName, getFile, queryPermission, requestPermission,
    isSameEntry: vi.fn(async () => true),
    createWritable: vi.fn(),
  };
}

async function activityFile(): Promise<File> {
  const bytes = await readFile(resolve(process.cwd(), "tests/fixtures/valid-activity.fit"));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], saved.source.fileName);
}

function putCalls() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
}

async function chooseSave(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Options" }));
  await user.click(screen.getByRole("menuitem", { name: "Save" }));
  return screen.findByRole("dialog", { name: /save/i });
}

async function editTitle(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.click(screen.getByRole("button", { name: "Options" }));
  await user.click(screen.getByRole("menuitem", { name: "Edit title" }));
  const input = screen.getByRole("textbox", { name: "Data panel title" });
  await user.clear(input);
  await user.type(input, title);
  await user.tab();
}

async function applyAxes(user: ReturnType<typeof userEvent.setup>, horizontal: string, vertical: string) {
  await user.click(screen.getByRole("button", { name: "Options" }));
  await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
  const dialog = await screen.findByRole("dialog", { name: "Axis Values" });
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), horizontal);
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), vertical);
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
}

function expectChartAxes(horizontal: string, vertical: string) {
  const chart = screen.getByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
  expect(JSON.parse(chart.getAttribute("data-selection") ?? "null")).toEqual({
    horizontalDataField: horizontal, verticalDataField: vertical,
  });
}

function closingIsBlocked() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(supportsPersistentActivityFileHandles).mockReturnValue(true);
  vi.mocked(createActivityHandleId).mockReturnValue(saved.source.handleId);
  vi.mocked(getActivityFileHandle).mockResolvedValue(handle());
  queryPermission.mockResolvedValue("granted");
  requestPermission.mockResolvedValue("granted");
  getFile.mockImplementation(activityFile);
  vi.mocked(parseFitActivity).mockResolvedValue({
    fileName: saved.source.fileName, startTime: new Date("2024-01-01T00:00:00Z"),
    startTimeSource: "activity", observations: [{ elapsedSeconds: 0, speedMps: 1.5 }],
    pauseIntervals: [], warnings: [],
  });
  localStorage.clear();
  fetchMock.mockImplementation(async () => collection(saved));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("panel setup persistence (T024)", () => {
  describe("axis persistence (T035)", () => {
    beforeEach(() => {
      fetchMock.mockImplementation(async () => collection(configured));
      vi.mocked(parseFitActivity).mockImplementation(async (fileName) => genericActivity(fileName));
    });

    it("keeps a declined axis change dirty without writing and restores the committed pair after reload", async () => {
      const user = userEvent.setup();
      const view = render(<ActivityScreen />);
      await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      expect(closingIsBlocked()).toBe(false);
      await applyAxes(user, "timestamp", "distance");
      await editTitle(user, saved.title);
      expectChartAxes("timestamp", "distance");
      expect(closingIsBlocked()).toBe(true);
      const dialog = await chooseSave(user);
      expect(putCalls()).toHaveLength(0);
      await user.click(within(dialog).getByRole("button", { name: /cancel|no|decline/i }));
      expectChartAxes("timestamp", "distance");
      expect(closingIsBlocked()).toBe(true);
      expect(putCalls()).toHaveLength(0);

      view.unmount();
      render(<ActivityScreen />);
      await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      expectChartAxes("distance", "enhanced_speed");
      expect(closingIsBlocked()).toBe(false);
      expect(putCalls()).toHaveLength(0);
    });

    it("retries a failed axis save without replacing the committed pair, then restores the successful save", async () => {
      const user = userEvent.setup();
      let committed = { ...configured };
      let writes = 0;
      fetchMock.mockImplementation(async (_input, init) => {
        if (init?.method !== "PUT") return collection(committed, writes > 1 ? nextRevision : revision);
        if (++writes === 1) return Response.json(
          { title: "Save unavailable", status: 503 }, { status: 503 },
        );
        committed = { ...committed, ...JSON.parse(String(init.body)) };
        return savedResponse();
      });
      const view = render(<ActivityScreen />);
      await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      await applyAxes(user, "timestamp", "distance");
      await editTitle(user, saved.title);
      expect(closingIsBlocked()).toBe(true);

      let dialog = await chooseSave(user);
      await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
      const error = await screen.findByRole("alertdialog");
      expect(error).toHaveTextContent(/save|retry/i);
      expect(committed.horizontalDataField).toBe("distance");
      expect(committed.verticalDataField).toBe("enhanced_speed");
      expectChartAxes("timestamp", "distance");
      expect(closingIsBlocked()).toBe(true);
      expect(JSON.parse(String(putCalls()[0][1]?.body))).toMatchObject({
        title: saved.title, x: saved.x, y: saved.y, width: saved.width, height: saved.height,
        horizontalDataField: "timestamp", verticalDataField: "distance", source: saved.source,
      });
      expect(Object.keys(JSON.parse(String(putCalls()[0][1]?.body))).sort()).toEqual([
        "height", "horizontalDataField", "source", "title", "verticalDataField", "width", "x", "y",
      ]);
      await user.click(within(error).getByRole("button", { name: "Dismiss" }));
      dialog = await chooseSave(user);
      await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
      await waitFor(() => expect(closingIsBlocked()).toBe(false));
      expect(putCalls()).toHaveLength(2);
      expect(putCalls()[0][1]?.body).toEqual(putCalls()[1][1]?.body);
      expect(committed.horizontalDataField).toBe("timestamp");
      expect(committed.verticalDataField).toBe("distance");

      view.unmount();
      render(<ActivityScreen />);
      await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      expectChartAxes("timestamp", "distance");
      expect(closingIsBlocked()).toBe(false);
    });
  });

  it("keeps first use blank and performs no write before Save confirmation", async () => {
    fetchMock.mockImplementation(async () => collection(null));
    render(<ActivityScreen />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe(endpoint);
    expect(screen.getByText("No file selected")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(putCalls()).toHaveLength(0);
    expect(getActivityFileHandle).not.toHaveBeenCalled();
  });

  describe("source replacement and restoration (T027)", () => {
    beforeEach(() => {
      fetchMock.mockImplementation(async () => collection(configured));
      vi.mocked(parseFitActivity).mockImplementation(async (fileName) => genericActivity(fileName));
    });

    it("restores a configured chart and reuses both axes for a compatible replacement", async () => {
      const user = userEvent.setup();
      render(<ActivityScreen />);
      await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      expectConfiguredChart(saved.source.fileName);

      await user.upload(screen.getByLabelText("Activity file"), new File(["replacement"], "compatible.fit"));
      await screen.findByRole("img", { name: "Speed chart for compatible.fit" });
      expect(screen.getByText("compatible.fit", { exact: true })).toBeInTheDocument();
      expectConfiguredChart("compatible.fit");
      expect(screen.queryByRole("button", { name: "Activity warnings" })).not.toBeInTheDocument();
    });

    it("restores a saved elapsed-time axis using derived values", async () => {
      fetchMock.mockImplementation(async () => collection({
        ...configured, horizontalDataField: "time_from_course", verticalDataField: "speed",
      }));
      const { parseFitActivity: parseRealFit } = await vi.importActual<typeof import("../../src/adapters/fitActivity.ts")>(
        "../../src/adapters/fitActivity.ts",
      );
      vi.mocked(parseFitActivity).mockImplementation(parseRealFit);
      render(<ActivityScreen />);
      const chart = await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
      expect(JSON.parse(chart.getAttribute("data-selection") ?? "null")).toEqual({
        horizontalDataField: "time_from_course", verticalDataField: "speed",
      });
      expect(JSON.parse(chart.getAttribute("data-points") ?? "null").slice(0, 3)).toMatchObject([
        { horizontalValue: { kind: "number", value: 0, unit: "s" } },
        { horizontalValue: { kind: "number", value: 1, unit: "s" } },
        { horizontalValue: { kind: "number", value: 4, unit: "s" } },
      ]);
      expect(putCalls()).toHaveLength(0);
    });

    it.each(["distance", "enhanced_speed"] as const)(
      "keeps the chart blank and identifies %s when a replacement lacks that selected field",
      async (missing) => {
        const user = userEvent.setup();
        vi.mocked(parseFitActivity).mockImplementation(async (fileName) =>
          genericActivity(fileName, fileName === "incompatible.fit" ? missing : undefined));
        render(<ActivityScreen />);
        await screen.findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });

        await user.upload(screen.getByLabelText("Activity file"), new File(["replacement"], "incompatible.fit"));
        await screen.findByText("incompatible.fit", { exact: true });
        await waitFor(() => expect(screen.queryByRole("img")).not.toBeInTheDocument());
        const warning = await screen.findByRole("button", { name: "Activity warnings" });
        expect(warning).toHaveAccessibleDescription(new RegExp(
          missing === "distance" ? "distance" : "enhanced speed", "i",
        ));
      },
    );

    it("retains configured metadata while an unavailable saved source leaves the chart blank", async () => {
      vi.mocked(getActivityFileHandle).mockResolvedValue(null);
      render(<ActivityScreen />);
      await screen.findByText(saved.source.fileName, { exact: true });
      expect(screen.getByRole("heading", { name: saved.title })).toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Activity warnings" })).toHaveAccessibleDescription(/unavailable/i);
      expect(parseFitActivity).not.toHaveBeenCalled();
      expect(putCalls()).toHaveLength(0);
    });

    it("recovers an unavailable configured source and clears the missing-axis warning after a usable selection", async () => {
      const user = userEvent.setup();
      queryPermission.mockResolvedValue("prompt");
      vi.mocked(parseFitActivity).mockImplementation(async (fileName) =>
        genericActivity(fileName, "enhanced_speed"));
      render(<ActivityScreen />);
      await user.click(await screen.findByRole("button", { name: "Reload activity" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Activity warnings" }))
        .toHaveAccessibleDescription(/enhanced speed/i));
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(requestPermission).toHaveBeenCalledWith({ mode: "read" });
      await applyAxes(user, "timestamp", "timestamp");
      expectChartAxes("timestamp", "timestamp");
      expect(screen.queryByRole("button", { name: "Activity warnings" })).not.toBeInTheDocument();
      expect(putCalls()).toHaveLength(0);
    });

    it("restores an incompatible configured source as blank and preserves its warning after a failed replacement", async () => {
      const user = userEvent.setup();
      vi.mocked(parseFitActivity).mockImplementation(async (fileName) => {
        if (fileName === "bad.fit") throw new Error("Invalid replacement");
        return genericActivity(fileName, "enhanced_speed");
      });
      render(<ActivityScreen />);
      await screen.findByText(saved.source.fileName, { exact: true });
      await waitFor(() => expect(screen.getByRole("button", { name: "Activity warnings" }))
        .toHaveAccessibleDescription(/enhanced speed/i));
      expect(screen.queryByRole("img")).not.toBeInTheDocument();

      await user.upload(screen.getByLabelText("Activity file"), new File(["bad"], "bad.fit"));
      await screen.findByRole("alertdialog", { name: "Activity import failed" });
      expect(screen.getByText(saved.source.fileName, { exact: true })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Activity warnings" }))
        .toHaveAccessibleDescription(/enhanced speed/i);
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("does not infer axis selections from a restored legacy source", async () => {
      const user = userEvent.setup();
      fetchMock.mockImplementation(async () => collection(saved));
      render(<ActivityScreen />);
      await screen.findByText(saved.source.fileName, { exact: true });
      await waitFor(() => expect(parseFitActivity).toHaveBeenCalled());
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Options" }));
      await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
      const dialog = await screen.findByRole("dialog", { name: "Axis Values" });
      expect(within(dialog).getByRole("combobox", { name: "Horiz." })).toHaveValue("");
      expect(within(dialog).getByRole("combobox", { name: "Vert." })).toHaveValue("");
    });
  });

  it("restores geometry and an already-authorized handle without prompting or marking the setup dirty", async () => {
    render(<ActivityScreen />);
    expect(await screen.findByText(saved.source.fileName, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: saved.title })).toBeInTheDocument();
    const panel = screen.getByRole("region", { name: "Data Panel" });
    expect(panel).toHaveStyle({ left: "0px", top: "20px", width: "500px", height: "260px" });
    expect(getActivityFileHandle).toHaveBeenCalledWith(saved.source.handleId);
    expect(queryPermission).toHaveBeenCalled();
    expect(getFile).toHaveBeenCalledTimes(1);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(closingIsBlocked()).toBe(false);
  });

  it.each(["missing", "denied", "prompt", "unsupported", "session-only", "deleted-file"])(
    "preserves the saved title and metadata with a blank chart when the source is %s", async (reason) => {
      if (reason === "missing") vi.mocked(getActivityFileHandle).mockResolvedValue(null);
      if (reason === "denied" || reason === "prompt") queryPermission.mockResolvedValue(reason);
      if (reason === "unsupported") vi.mocked(supportsPersistentActivityFileHandles).mockReturnValue(false);
      if (reason === "session-only") fetchMock.mockImplementation(async () => collection({
        ...saved, source: { ...saved.source, handleId: null },
      }));
      if (reason === "deleted-file") getFile.mockRejectedValue(new DOMException("File missing", "NotFoundError"));
      render(<ActivityScreen />);
      expect(await screen.findByText(saved.source.fileName, { exact: true })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: saved.title })).toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Data Panel" })).toHaveStyle({
        top: "20px", width: "500px", height: "260px",
      });
      expect(screen.getByRole("button", { name: /unavailable|warning/i })).toBeInTheDocument();
      expect(requestPermission).not.toHaveBeenCalled();
      if (reason !== "deleted-file") expect(getFile).not.toHaveBeenCalled();
      expect(putCalls()).toHaveLength(0);
      expect(closingIsBlocked()).toBe(false);
    },
  );

  it("surfaces a setup load failure instead of silently treating it as no saved setup", async () => {
    fetchMock.mockResolvedValue(Response.json(
      { title: "Setup store unavailable", detail: "Please retry.", status: 503 },
      { status: 503, headers: { "Content-Type": "application/problem+json" } },
    ));
    render(<ActivityScreen />);
    const error = await screen.findByRole("alertdialog");
    expect(error).toHaveTextContent(/setup|unavailable|retry/i);
    expect(getActivityFileHandle).not.toHaveBeenCalled();
    expect(putCalls()).toHaveLength(0);
  });

  it("reloads the saved activity after a user grants read permission without changing saved metadata", async () => {
    const user = userEvent.setup();
    queryPermission.mockResolvedValue("prompt");
    render(<ActivityScreen />);
    const reload = await screen.findByRole("button", { name: "Reload activity" });
    expect(requestPermission).not.toHaveBeenCalled();
    expect(getFile).not.toHaveBeenCalled();
    await user.click(reload);
    await screen.findByText(saved.source.fileName, { exact: true });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(requestPermission).toHaveBeenCalledWith({ mode: "read" });
    expect(getFile).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: saved.title })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reload activity" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Options" })).toHaveFocus();
    expect(putCalls()).toHaveLength(0);
    expect(closingIsBlocked()).toBe(false);
  });

  it("restores focus to the reloaded panel rather than another panel", async () => {
    const user = userEvent.setup();
    queryPermission.mockResolvedValue("prompt");
    fetchMock.mockResolvedValue(Response.json({
      initialized: true,
      panels: [
        { ...saved, id: "00000000-0000-4000-8000-000000000001", title: "Other panel", source: null, revision },
        { ...saved, revision },
      ],
    }));
    render(<ActivityScreen />);
    const reload = await screen.findByRole("button", { name: "Reload activity" });
    const ownPanel = reload.closest("section[aria-label='Data Panel']");
    if (!(ownPanel instanceof HTMLElement)) throw new Error("Panel not found");
    const ownOptions = within(ownPanel).getByRole("button", { name: "Options" });
    await user.click(reload);
    await waitFor(() => expect(ownOptions).toHaveFocus());
    expect(putCalls()).toHaveLength(0);
  });

  it("protects a recovered unsaved edit while its saved source is still loading", async () => {
    const { id, ownerId: _ownerId, ...metadata } = saved;
    await storePendingMutation({
      operationId: "c3ee2a3d-7c14-4b48-932e-e4847aa7890c",
      panelId: id,
      method: "PUT",
      precondition: `"${revision}"`,
      request: { ...metadata, title: "Pending edit" },
    });
    fetchMock.mockImplementation(async (_input, init) => init?.method === "PUT"
      ? Response.json({ title: "Unavailable", status: 503 }, { status: 503 })
      : collection(saved));
    vi.mocked(getActivityFileHandle).mockReturnValue(new Promise(() => {}));
    render(<ActivityScreen />);
    expect(await screen.findByText(/operations could not be confirmed/i)).toBeInTheDocument();
    expect(closingIsBlocked()).toBe(true);
  });

  it("retains the saved title and allows retry when read authorization is declined", async () => {
    const user = userEvent.setup();
    queryPermission.mockResolvedValue("prompt");
    requestPermission.mockResolvedValueOnce("denied").mockResolvedValueOnce("granted");
    render(<ActivityScreen />);
    await user.click(await screen.findByRole("button", { name: "Reload activity" }));
    const error = await screen.findByRole("alertdialog");
    expect(error).toHaveTextContent(/allow access and retry/i);
    expect(screen.getByRole("heading", { name: saved.title })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(getFile).not.toHaveBeenCalled();
    expect(putCalls()).toHaveLength(0);
    expect(closingIsBlocked()).toBe(false);
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    await user.click(screen.getByRole("button", { name: "Reload activity" }));
    await screen.findByText(saved.source.fileName, { exact: true });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(requestPermission).toHaveBeenCalledTimes(2);
  });

  it("declines Save without a write, keeps unsaved values and the unconfigured chart blank", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    expect(await screen.findByText(saved.source.fileName, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await editTitle(user, "Unsaved ride");
    const dialog = await chooseSave(user);
    expect(putCalls()).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /cancel|no|decline/i }));
    expect(screen.queryByRole("textbox", { name: "Data panel title" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Unsaved ride" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(putCalls()).toHaveLength(0);
    expect(closingIsBlocked()).toBe(true);
  });

  it("confirms first Save, sends current metadata and becomes clean only after commit", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(collection(null));
    let commit!: (response: Response) => void;
    let committed: object | null = null;
    fetchMock.mockImplementationOnce((input, init) => {
      committed = { ...JSON.parse(String(init?.body)), id: String(input).split("/").at(-1), ownerId: "default" };
      return new Promise<Response>((resolveResponse) => { commit = resolveResponse; });
    });
    fetchMock.mockImplementation(async () => collection(committed, nextRevision));
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    await editTitle(user, "First save");
    const dialog = await chooseSave(user);
    expect(putCalls()).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: /^(save\b|confirm\b|yes$)/i }));
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    const [, init] = putCalls()[0];
    const metadata = JSON.parse(String(init?.body));
    expect(metadata).toEqual({
      title: "First save", x: 0, y: 0, width: expect.any(Number), height: expect.any(Number),
      horizontalDataField: null, verticalDataField: null, source: null,
    });
    expect(closingIsBlocked()).toBe(true);
    commit(savedResponse());
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(screen.getByRole("heading", { name: "First save" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Data panel title" })).not.toBeInTheDocument();
  });

  it("retains unsaved values on a failed save and allows a successful retry", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(collection(saved))
      .mockResolvedValueOnce(Response.json(
        { title: "Save failed", detail: "Please retry.", status: 503 },
        { status: 503, headers: { "Content-Type": "application/problem+json" } },
      ))
      .mockResolvedValueOnce(savedResponse())
      .mockImplementation(async () => collection({ ...saved, title: "Retry ride" }, nextRevision));
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Retry ride");
    const firstDialog = await chooseSave(user);
    await user.click(within(firstDialog).getByRole("button", { name: /^(save\b|confirm\b|yes$)/i }));
    const error = await screen.findByRole("alertdialog");
    expect(error).toHaveTextContent(/save|retry|failed/i);
    expect(screen.getByRole("heading", { name: "Retry ride" })).toBeInTheDocument();
    expect(closingIsBlocked()).toBe(true);
    await user.click(within(error).getByRole("button", { name: /dismiss|close|ok/i }));
    const retryDialog = await chooseSave(user);
    await user.click(within(retryDialog).getByRole("button", { name: /^(save\b|confirm\b|yes$)/i }));
    await waitFor(() => expect(putCalls()).toHaveLength(2));
    expect(putCalls()[0][1]?.body).toEqual(putCalls()[1][1]?.body);
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
  });

  it("allows a new save after a definite rejection without reusing the rejected snapshot", async () => {
    const user = userEvent.setup();
    let remote = { ...saved, source: null as typeof saved.source | null };
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== "PUT") return collection(remote, putCalls().length > 1 ? nextRevision : revision);
      if (putCalls().length === 1) return Response.json({ title: "Rejected" }, { status: 400 });
      remote = { ...remote, ...JSON.parse(String(init.body)) };
      return savedResponse();
    });
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Rejected title");
    let dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    const error = await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" });
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    await editTitle(user, "Corrected title");
    dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(putCalls()).toHaveLength(2);
    expect(JSON.parse(String(putCalls()[1][1]?.body)).title).toBe("Corrected title");
    expect(new Headers(putCalls()[1][1]?.headers).get("Idempotency-Key"))
      .not.toBe(new Headers(putCalls()[0][1]?.headers).get("Idempotency-Key"));
  });

  it("keeps an independent dirty panel and its title draft while another panel is saved", async () => {
    const user = userEvent.setup();
    const one = { ...saved, id: "00000000-0000-4000-8000-000000000001", title: "One", source: null, revision };
    const two = { ...saved, id: "00000000-0000-4000-8000-000000000002", title: "Two", source: null, revision };
    let panels = [one, two];
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method !== "PUT") return Response.json({ initialized: true, panels });
      const id = String(input).split("/").at(-1);
      panels = panels.map((panel) => panel.id === id
        ? { ...panel, ...JSON.parse(String(init.body)), revision: nextRevision } : panel);
      return savedResponse();
    });
    render(<ActivityScreen />);
    const first = (await screen.findByRole("heading", { name: "One" })).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    const second = screen.getByRole("heading", { name: "Two" }).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(second).getByRole("textbox", { name: "Data panel title" }), " draft");
    expect(closingIsBlocked()).toBe(true);
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save panel setup" })).not.toBeInTheDocument());
    expect(within(second).getByRole("heading", { name: "Two draft" })).toBeInTheDocument();
    expect(closingIsBlocked()).toBe(true);
  });

  it("preserves edits made during an in-flight save and permits editing another panel", async () => {
    const user = userEvent.setup();
    const one = { ...saved, id: "00000000-0000-4000-8000-000000000001", title: "One", source: null, revision };
    const two = { ...saved, id: "00000000-0000-4000-8000-000000000002", title: "Two", source: null, revision };
    let panels = [one, two];
    let complete!: (response: Response) => void;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method !== "PUT") return Response.json({ initialized: true, panels });
      const id = String(input).split("/").at(-1);
      panels = panels.map((panel) => panel.id === id
        ? { ...panel, ...JSON.parse(String(init.body)), revision: nextRevision } : panel);
      return new Promise<Response>((resolve) => { complete = resolve; });
    });
    render(<ActivityScreen />);
    const first = (await screen.findByRole("heading", { name: "One" })).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    const second = screen.getByRole("heading", { name: "Two" }).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(first).getByRole("textbox", { name: "Data panel title" }), " later");
    await user.keyboard("{Enter}");
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(second).getByRole("textbox", { name: "Data panel title" }), " changed");
    await user.keyboard("{Enter}");
    complete(savedResponse());
    await waitFor(() => expect(within(first).getByRole("heading", { name: "One later" })).toBeInTheDocument());
    expect(within(second).getByRole("heading", { name: "Two changed" })).toBeInTheDocument();
    await waitFor(() => expect(closingIsBlocked()).toBe(true));
    expect(JSON.parse(String(putCalls()[0][1]?.body)).title).toBe("One");
  });

  it("does not send a save when journaling fails and retries after storage recovers", async () => {
    const user = userEvent.setup();
    let remote = { ...saved, source: null as typeof saved.source | null };
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== "PUT") return collection(remote, putCalls().length ? nextRevision : revision);
      remote = { ...remote, ...JSON.parse(String(init.body)) };
      return savedResponse();
    });
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Local change");
    const denyStorage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage unavailable", "QuotaExceededError");
    });
    const dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" });
    expect(putCalls()).toHaveLength(0);
    expect(closingIsBlocked()).toBe(true);
    denyStorage.mockRestore();
    await user.click(within(screen.getByRole("alertdialog", { name: "Panel setup could not be saved" }))
      .getByRole("button", { name: "Dismiss" }));
    const retry = await chooseSave(user);
    await user.click(within(retry).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(putCalls()).toHaveLength(1);
  });

  it("recovers a new panel's uncertain save after reload using the original request and key", async () => {
    const user = userEvent.setup();
    let writes = 0;
    let committed: object | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method !== "PUT") return collection(committed, nextRevision);
      if (++writes < 3) throw new Error("offline");
      committed = { ...JSON.parse(String(init.body)), id: String(input).split("/").at(-1), ownerId: "default" };
      return savedResponse();
    });
    const view = render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    await editTitle(user, "Unsure first save");
    let dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" });
    view.unmount();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Unsure first save" });
    expect(screen.getAllByRole("region", { name: "Data Panel" })).toHaveLength(1);
    dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(putCalls()).toHaveLength(3);
    expect(new Set(putCalls().map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"))).size).toBe(1);
    expect(new Set(putCalls().map(([, init]) => String(init?.body))).size).toBe(1);
  });

  it("restores an authorized panel independently when another panel's source is denied", async () => {
    const otherHandleId = "e8d2fabc-8d55-46f2-a9ea-4c0dbcc8d31b";
    const permitted = { ...handle(), queryPermission: vi.fn(async () => "granted" as const) };
    const denied = { ...handle(), queryPermission: vi.fn(async () => "denied" as const) };
    vi.mocked(getActivityFileHandle).mockImplementation(async (id) => id === otherHandleId ? denied : permitted);
    vi.mocked(parseFitActivity).mockImplementation(async (fileName) => genericActivity(fileName));
    fetchMock.mockResolvedValue(Response.json({
      initialized: true,
      panels: [
        { ...configured, id: "00000000-0000-4000-8000-000000000001", title: "Available", revision },
        { ...configured, id: "00000000-0000-4000-8000-000000000002", title: "Denied", revision,
          source: { fileName: "denied.fit", handleId: otherHandleId } },
      ],
    }));
    render(<ActivityScreen />);
    const available = (await screen.findByRole("heading", { name: "Available" })).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    const unavailable = screen.getByRole("heading", { name: "Denied" }).closest<HTMLElement>("section[aria-label='Data Panel']")!;
    await within(available).findByRole("img", { name: `Speed chart for ${saved.source.fileName}` });
    await waitFor(() => expect(within(unavailable).getByRole("button", { name: "Activity warnings" }))
      .toHaveAccessibleDescription(/unavailable/i));
    expect(within(unavailable).queryByRole("img")).not.toBeInTheDocument();
    expect(getFile).toHaveBeenCalledTimes(1);
  });

  it("keeps local edits after a stale save and confirms a new save against the current revision", async () => {
    const user = userEvent.setup();
    let remote = { ...saved, source: null as typeof saved.source | null };
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== "PUT") return collection(remote, putCalls().length ? nextRevision : revision);
      if (putCalls().length === 1) {
        remote = { ...remote, title: "Server title" };
        return Response.json({ title: "Conflict" }, { status: 412 });
      }
      remote = { ...remote, ...JSON.parse(String(init.body)) };
      return savedResponse();
    });
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Local title");
    const dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Panel conflict" }))
      .getByRole("button", { name: "Keep local changes" }));
    expect(screen.getByRole("heading", { name: "Local title" })).toBeInTheDocument();
    expect(closingIsBlocked()).toBe(true);
    expect(putCalls()).toHaveLength(1);
    const retry = await chooseSave(user);
    await user.click(within(retry).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(new Headers(putCalls()[1][1]?.headers).get("If-Match")).toBe(`"${nextRevision}"`);
    expect(JSON.parse(String(putCalls()[1][1]?.body)).title).toBe("Local title");
  });

  it("accepts a conflicting server save after discard and saves against its revision", async () => {
    const user = userEvent.setup();
    let remote = { ...saved, source: null as typeof saved.source | null };
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method !== "PUT") return collection(remote, putCalls().length ? nextRevision : revision);
      if (putCalls().length === 1) {
        remote = { ...remote, title: "Server title" };
        return Response.json({ title: "Conflict" }, { status: 412 });
      }
      remote = { ...remote, ...JSON.parse(String(init.body)) };
      return savedResponse();
    });
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Local title");
    const dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    const conflict = await screen.findByRole("dialog", { name: "Panel conflict" });
    await user.click(within(conflict).getByRole("button", { name: "Accept server state" }));
    expect(within(conflict).getByText(/discard your unsaved changes/i)).toBeInTheDocument();
    await user.click(within(conflict).getByRole("button", { name: "Discard changes" }));
    await screen.findByRole("heading", { name: "Server title" });
    await editTitle(user, "New title");
    const retry = await chooseSave(user);
    await user.click(within(retry).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(new Headers(putCalls()[1][1]?.headers).get("If-Match")).toBe(`"${nextRevision}"`);
    expect(JSON.parse(String(putCalls()[1][1]?.body)).title).toBe("New title");
  });

  it.each([400, 412, 503])("retries only the authoritative read after a confirmed save when GET returns %s", async (status) => {
    const user = userEvent.setup();
    let reads = 0;
    let remote = { ...saved, source: null as typeof saved.source | null };
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === "PUT") {
        remote = { ...remote, ...JSON.parse(String(init.body)) };
        return savedResponse();
      }
      if (++reads === 2) return Response.json({ title: "Read failed" }, { status });
      return collection(remote, reads > 1 ? nextRevision : revision);
    });
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Saved but unread");
    const dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" }))
      .getByRole("button", { name: "Dismiss" }));
    const retry = await chooseSave(user);
    await user.click(within(retry).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(putCalls()).toHaveLength(1);
    expect(reads).toBe(3);
  });

  it("clears dirty state when every saved field is restored and ignores workspace-only grid changes", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: saved.title });
    await editTitle(user, "Changed");
    expect(closingIsBlocked()).toBe(true);
    await editTitle(user, saved.title);
    expect(closingIsBlocked()).toBe(false);
    await user.click(screen.getByRole("menuitem", { name: "View" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Data Area Grid" }));
    expect(closingIsBlocked()).toBe(false);
    expect(putCalls()).toHaveLength(0);
  });

  it("blocks API writes after a local-handle storage failure and retries storage before saving", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("showOpenFilePicker", vi.fn().mockResolvedValue([handle()]));
    let committed: object | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method !== "PUT") return collection(committed, committed ? nextRevision : revision);
      committed = { ...JSON.parse(String(init.body)), id: String(input).split("/").at(-1), ownerId: "default" };
      return savedResponse();
    });
    vi.mocked(storeActivityFileHandle)
      .mockRejectedValueOnce(new DOMException("Storage full", "QuotaExceededError"))
      .mockRejectedValueOnce(new DOMException("Storage still full", "QuotaExceededError"))
      .mockResolvedValueOnce(undefined);
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Open file picker" }));
    const error = await screen.findByRole("alertdialog");
    expect(error).toHaveTextContent(/reference.*stored|retry/i);
    expect(screen.getByText(saved.source.fileName, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    const failedSave = await chooseSave(user);
    await user.click(within(failedSave).getByRole("button", { name: "Confirm save" }));
    const retryError = await screen.findByRole("alertdialog");
    expect(putCalls()).toHaveLength(0);
    expect(closingIsBlocked()).toBe(true);
    await user.click(within(retryError).getByRole("button", { name: "Dismiss" }));
    const successfulSave = await chooseSave(user);
    await user.click(within(successfulSave).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    expect(storeActivityFileHandle).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(putCalls()[0][1]?.body)).source).toEqual(saved.source);
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
  });

  it("retries handle identifier creation and retains the stored identifier after an API failure", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("showOpenFilePicker", vi.fn().mockResolvedValue([handle()]));
    vi.mocked(createActivityHandleId).mockImplementationOnce(() => {
      throw new Error("Identifier generation failed");
    });
    let writes = 0;
    let committed: object | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method !== "PUT") return collection(committed, committed ? nextRevision : revision);
      if (++writes === 1) return Response.json({ title: "Save unavailable", status: 503 }, { status: 503 });
      committed = { ...JSON.parse(String(init.body)), id: String(input).split("/").at(-1), ownerId: "default" };
      return savedResponse();
    });
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Open file picker" }));
    let error = await screen.findByRole("alertdialog");
    expect(storeActivityFileHandle).not.toHaveBeenCalled();
    expect(putCalls()).toHaveLength(0);
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    let dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    error = await screen.findByRole("alertdialog");
    expect(JSON.parse(String(putCalls()[0][1]?.body)).source).toEqual(saved.source);
    expect(closingIsBlocked()).toBe(true);
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    dialog = await chooseSave(user);
    await user.click(within(dialog).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(closingIsBlocked()).toBe(false));
    expect(putCalls()[0][1]?.body).toBe(putCalls()[1][1]?.body);
    expect(createActivityHandleId).toHaveBeenCalledTimes(2);
    expect(storeActivityFileHandle).toHaveBeenCalledTimes(1);
  });

  it("surfaces a synchronous native-picker failure and removes the picker overlay", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => collection(null));
    vi.stubGlobal("showOpenFilePicker", vi.fn(() => {
      throw new DOMException("Picker blocked", "SecurityError");
    }));
    render(<ActivityScreen />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Open file picker" }));
    const error = await screen.findByRole("alertdialog");
    expect(error).toHaveTextContent(/could not be opened/i);
    expect(screen.queryByTestId("file-picker-backdrop")).not.toBeInTheDocument();
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    expect(screen.getByRole("button", { name: "Options" }).closest("[inert]")).toBeNull();
  });
});
