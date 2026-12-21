import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxisSelection, SelectedActivity } from "../../src/domain/activity.ts";
import { ActivityImportError } from "../../src/domain/importError.ts";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import "../../src/styles/theme.css";

vi.mock("../../src/adapters/fitActivity.ts", () => ({
  parseFitActivity: vi.fn(),
}));

vi.mock("../../src/components/GenericDataChart.tsx", async () => {
  const { createElement } = await import("react");

  return {
    GenericDataChart: ({ activity, selection }: { activity: SelectedActivity; selection: AxisSelection }) =>
      createElement("div", {
        role: "img",
        "aria-label": `Speed chart for ${activity.fileName}`,
        "data-selection": JSON.stringify(selection),
      }),
  };
});

async function loadActivityFile(name: string): Promise<File> {
  const bytes = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type: "application/octet-stream" });
}

async function waitForActivity(fileName: string) {
  await screen.findByText(fileName, { exact: true });
  await waitFor(() => expect(screen.queryByText("Validating activity file...")).not.toBeInTheDocument());
}

function createActivity(
  fileName: string,
  warnings: SelectedActivity["warnings"] = [],
): SelectedActivity {
  return {
    fileName,
    startTime: new Date("2024-01-01T00:00:00.000Z"),
    startTimeSource: "activity",
    observations: [{ elapsedSeconds: 0, speedMps: 1.5 }],
    pauseIntervals: [],
    warnings,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

beforeEach(() => {
  vi.mocked(parseFitActivity).mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: false, panels: [] })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("activity loading screen", () => {
  it("blocks interaction during a failed axis refresh, preserves the chart, and restores interaction after retry", async () => {
    const user = userEvent.setup();
    let failNextRead = false;
    const records: NonNullable<SelectedActivity["records"]> = new Proxy([{
      recordIndex: 0,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00Z") },
        distance: { kind: "number", value: 10, unit: "m" },
        speed: { kind: "number", value: 4, unit: "m/s" },
      },
    }], {
      get(target, property, receiver) {
        if (property === "0" && failNextRead) {
          failNextRead = false;
          throw new Error("Temporary chart projection failure");
        }
        return Reflect.get(target, property, receiver);
      },
    });
    vi.mocked(parseFitActivity).mockResolvedValue({ ...createActivity("refresh.fit"), records });
    const { container } = render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload((await screen.findByLabelText("Activity file")), new File(["FIT"], "refresh.fit"));
    await waitForActivity("refresh.fit");

    async function openDialog() {
      await user.click(screen.getByRole("button", { name: "Options" }));
      await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
      return screen.getByRole("dialog", { name: "Axis Values" });
    }

    let dialog = await openDialog();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "timestamp");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "speed");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
    const chart = screen.getByRole("img", { name: "Speed chart for refresh.fit" });
    const previousSelection = chart.getAttribute("data-selection");
    const content = container.querySelector(".data-panel")?.parentElement;
    expect(content).not.toBeNull();

    dialog = await openDialog();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), "distance");
    failNextRead = true;
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(content).toHaveAttribute("inert");
    expect(content).toHaveAttribute("aria-busy", "true");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Refreshing chart...");
    expect(container.querySelector(".activity-screen__setup-loading")).toHaveTextContent("Refreshing chart...");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/temporary chart projection failure/i);
    expect(content).not.toHaveAttribute("inert");
    expect(content).toHaveAttribute("aria-busy", "false");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    expect(container.querySelector(".activity-screen__setup-loading")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Speed chart for refresh.fit" })).toHaveAttribute("data-selection", previousSelection);
    expect(screen.getByRole("heading", { name: "Speed / Record timestamp (raw)" })).toBeInTheDocument();
    expect(screen.getByText("refresh.fit", { exact: true })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Retry chart refresh" }));
    expect(content).toHaveAttribute("inert");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Refreshing chart...");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
    expect(content).not.toHaveAttribute("inert");
    expect(content).toHaveAttribute("aria-busy", "false");
    expect(container.querySelector(".activity-screen__setup-loading")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Speed chart for refresh.fit" })).toHaveAttribute(
      "data-selection",
      JSON.stringify({ horizontalDataField: "distance", verticalDataField: "speed" }),
    );
    expect(screen.getByRole("heading", { name: "Speed / Distance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Options" })).toBeEnabled();
  });

  it("edits the panel title while an unconfigured chart remains blank", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), file);
    await waitForActivity(file.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit title" }));

    const titleInput = screen.getByRole("textbox", {
      name: "Data panel title",
    });
    expect(titleInput).toHaveFocus();
    expect(titleInput.closest("header")).toHaveClass("data-panel__title--selected");
    expect(getComputedStyle(titleInput).backgroundColor).toBe("rgb(255, 255, 255)");
    await user.clear(titleInput);
    await user.type(titleInput, "a".repeat(220));
    await user.tab();

    expect(await screen.findByRole("heading", { level: 2, name: "a".repeat(200) })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("starts blank with no selected file or chart", async () => {
    render(<ActivityScreen />);

    expect(await screen.findByText("No file selected")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("accepts one file, shows validation, then identifies the loaded activity", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    const result = deferred<SelectedActivity>();
    vi.mocked(parseFitActivity).mockReturnValue(result.promise);

    render(<ActivityScreen />);

    const picker = (await screen.findByLabelText("Activity file"));
    expect(picker).toHaveAttribute("type", "file");
    expect(picker).not.toHaveAttribute("multiple");

    await user.upload(picker, file);

    expect(screen.getByRole("status")).toHaveTextContent(/validat/i);
    expect(screen.getByText(file.name, { exact: true })).toBeInTheDocument();
    expect(parseFitActivity).toHaveBeenCalledTimes(1);
    expect(parseFitActivity).toHaveBeenCalledWith(
      file.name,
      expect.any(ArrayBuffer),
    );

    result.resolve(createActivity(file.name));
    await waitForActivity(file.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(file.name, { exact: true })).toBeInTheDocument();
  });

  it("keeps activity data local and does not persist it", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ initialized: false, panels: [] }));
    const xhrSend = vi.spyOn(XMLHttpRequest.prototype, "send");
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), file);
    await waitForActivity(file.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/panel-setups");
    expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined();
    expect(xhrSend).not.toHaveBeenCalled();
    expect(storageWrite).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("retains the previous activity when a replacement fails", async () => {
    const user = userEvent.setup();
    const previousFile = await loadActivityFile("valid-activity.fit");
    const replacementFile = await loadActivityFile("no-speed.fit");
    vi.mocked(parseFitActivity)
      .mockResolvedValueOnce(createActivity(previousFile.name))
      .mockRejectedValueOnce(new ActivityImportError("missing-speed"));

    render(<ActivityScreen />);
    await user.upload(
      (await screen.findByLabelText("Activity file")),
      previousFile,
    );
    await waitForActivity(previousFile.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    await user.upload(
      (await screen.findByLabelText("Activity file")),
      replacementFile,
    );

    const dialog = await screen.findByRole("alertdialog", {
      name: "Activity import failed",
    });
    expect(dialog).toHaveTextContent(/speed/i);
    expect(screen.getByText(previousFile.name, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("explains omitted timestamps and missing-speed gaps", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("incomplete-data.fit");
    vi.mocked(parseFitActivity).mockResolvedValue(
      createActivity(file.name, [
        { type: "omitted-timestamp-less-records", count: 1 },
        { type: "missing-speed", count: 1 },
      ]),
    );

    render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), file);

    const warning = await screen.findByRole("button", { name: "Activity warnings" });
    const tooltip = screen.getByRole("tooltip", { hidden: true });
    expect(warning).toHaveAttribute("aria-describedby", tooltip.id);
    expect(tooltip).toHaveTextContent("Omitted 1 record without timestamps from the elapsed-time timeline.");
    expect(tooltip).toHaveTextContent("Speed is missing from 1 record.");
  });

  it("ignores an older result after a newer file is selected", async () => {
    const user = userEvent.setup();
    const olderFile = await loadActivityFile("valid-activity.fit");
    const newerFile = await loadActivityFile("recorded-zero.fit");
    const olderResult = deferred<SelectedActivity>();
    const newerResult = deferred<SelectedActivity>();
    vi.mocked(parseFitActivity).mockImplementation((fileName) =>
      fileName === olderFile.name ? olderResult.promise : newerResult.promise,
    );

    render(<ActivityScreen />);
    const picker = (await screen.findByLabelText("Activity file"));
    await user.upload(picker, olderFile);
    await user.upload(picker, newerFile);

    newerResult.resolve(createActivity(newerFile.name));
    await waitForActivity(newerFile.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    olderResult.resolve(createActivity(olderFile.name));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(newerFile.name, { exact: true })).toBeInTheDocument();
  });

  it("discards the selected activity when the screen session ends", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    const { unmount } = render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), file);
    await waitForActivity(file.name);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    unmount();
    render(<ActivityScreen />);

    expect(screen.queryByRole("img", { name: `Speed chart for ${file.name}` })).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
