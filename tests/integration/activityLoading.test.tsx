import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SelectedActivity } from "../../src/domain/activity.ts";
import { ActivityImportError } from "../../src/domain/importError.ts";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import "../../src/styles/theme.css";

vi.mock("../../src/adapters/fitActivity.ts", () => ({
  parseFitActivity: vi.fn(),
}));

vi.mock("../../src/components/SpeedChart.tsx", async () => {
  const { createElement } = await import("react");

  return {
    SpeedChart: ({ activity }: { activity: SelectedActivity }) =>
      createElement("div", {
        role: "img",
        "aria-label": `Speed chart for ${activity.fileName}`,
      }),
  };
});

async function loadActivityFile(name: string): Promise<File> {
  const bytes = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type: "application/octet-stream" });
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
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("activity loading screen", () => {
  it("edits the panel title without interrupting the loaded chart", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    render(<ActivityScreen />);
    await user.upload(screen.getByLabelText("Activity file"), file);
    const chart = await screen.findByRole("img", {
      name: `Speed chart for ${file.name}`,
    });

    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit title" }));

    const titleInput = screen.getByRole("textbox", {
      name: "Data panel title",
    });
    expect(titleInput).toHaveFocus();
    expect(getComputedStyle(titleInput.closest("header")!).backgroundColor).toBe(
      "rgb(255, 255, 255)",
    );
    await user.clear(titleInput);
    await user.type(titleInput, "a".repeat(220));
    await user.tab();

    expect(await screen.findByRole("heading", { level: 2, name: "a".repeat(200) })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: `Speed chart for ${file.name}` })).toBe(chart);
  });

  it("starts blank with no selected file or chart", () => {
    render(<ActivityScreen />);

    expect(screen.getByText("No file selected")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("accepts one file, shows validation, then identifies the loaded activity", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    const result = deferred<SelectedActivity>();
    vi.mocked(parseFitActivity).mockReturnValue(result.promise);

    render(<ActivityScreen />);

    const picker = screen.getByLabelText("Activity file");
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
    expect(
      await screen.findByRole("img", { name: `Speed chart for ${file.name}` }),
    ).toBeInTheDocument();
    expect(screen.getByText(file.name, { exact: true })).toBeInTheDocument();
  });

  it("keeps activity data local and does not persist it", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    const xhrSend = vi.spyOn(XMLHttpRequest.prototype, "send");
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    render(<ActivityScreen />);
    await user.upload(screen.getByLabelText("Activity file"), file);
    expect(await screen.findByRole("img", { name: `Speed chart for ${file.name}` })).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/panel-setup");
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
      screen.getByLabelText("Activity file"),
      previousFile,
    );
    expect(await screen.findByRole("img", { name: `Speed chart for ${previousFile.name}` })).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText("Activity file"),
      replacementFile,
    );

    const dialog = await screen.findByRole("alertdialog", {
      name: "Activity import failed",
    });
    expect(dialog).toHaveTextContent(/speed/i);
    expect(
      screen.getByRole("img", {
        name: `Speed chart for ${previousFile.name}`,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("img", {
        name: `Speed chart for ${replacementFile.name}`,
      }),
    ).not.toBeInTheDocument();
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
    await user.upload(screen.getByLabelText("Activity file"), file);

    const warning = await screen.findByRole("button", { name: "Activity warnings" });
    const tooltip = screen.getByRole("tooltip", { hidden: true });
    expect(warning).toHaveAttribute("aria-describedby", tooltip.id);
    expect(tooltip).toHaveTextContent("Omitted 1 record without timestamps.");
    expect(tooltip).toHaveTextContent("Speed is missing from 1 record; the chart shows a gap.");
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
    const picker = screen.getByLabelText("Activity file");
    await user.upload(picker, olderFile);
    await user.upload(picker, newerFile);

    newerResult.resolve(createActivity(newerFile.name));
    expect(await screen.findByRole("img", { name: `Speed chart for ${newerFile.name}` })).toBeInTheDocument();

    olderResult.resolve(createActivity(olderFile.name));
    expect(screen.queryByRole("img", { name: `Speed chart for ${olderFile.name}` })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: `Speed chart for ${newerFile.name}` })).toBeInTheDocument();
  });

  it("discards the selected activity when the screen session ends", async () => {
    const user = userEvent.setup();
    const file = await loadActivityFile("valid-activity.fit");
    vi.mocked(parseFitActivity).mockResolvedValue(createActivity(file.name));

    const { unmount } = render(<ActivityScreen />);
    await user.upload(screen.getByLabelText("Activity file"), file);
    expect(await screen.findByRole("img", { name: `Speed chart for ${file.name}` })).toBeInTheDocument();

    unmount();
    render(<ActivityScreen />);

    expect(screen.queryByRole("img", { name: `Speed chart for ${file.name}` })).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
