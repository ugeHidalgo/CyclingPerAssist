import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import * as fitActivity from "../../src/adapters/fitActivity.ts";
import type { AxisSelection, ChartPoint, SelectedActivity } from "../../src/domain/activity.ts";

vi.mock("../../src/components/GenericDataChart.tsx", async () => {
  const { createElement } = await import("react");
  return {
    GenericDataChart: ({ activity, selection, points }: {
      activity: SelectedActivity; selection: AxisSelection; points?: readonly ChartPoint[];
    }) => createElement("figure", {
      "aria-label": `Chart for ${activity.fileName}`,
      "data-selection": JSON.stringify(selection),
      "data-points": JSON.stringify(points),
    }),
  };
});

beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: false, panels: [] }))));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function loadFixture(name: string): Promise<File> {
  const bytes = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type: "application/octet-stream" });
}

function createFile(name: string, bytes: ArrayBuffer): File {
  return new File([bytes], name, { type: "application/octet-stream" });
}

async function expectFileError(file: File, message: RegExp) {
  const user = userEvent.setup();
  render(<ActivityScreen />);

  await user.upload((await screen.findByLabelText("Activity file")), file);

  const dialog = await screen.findByRole("alertdialog", {
    name: "Activity import failed",
  });
  expect(within(dialog).getByText(message)).toBeInTheDocument();
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(screen.queryByRole("figure")).not.toBeInTheDocument();

  await user.click(within(dialog).getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect((await screen.findByLabelText("Activity file"))).toHaveFocus();
}

describe("activity import errors", () => {
  it("explains that GPX is unsupported and recommends FIT", async () => {
    await expectFileError(
      await loadFixture("unsupported.gpx"),
      /only FIT files are supported.*choose a FIT file/i,
    );
  });

  it("explains empty content without publishing an activity", async () => {
    await expectFileError(
      createFile("empty.fit", new ArrayBuffer(0)),
      /empty/i,
    );
  });

  it("explains invalid content without publishing an activity", async () => {
    const invalid = new TextEncoder().encode("not a supported activity");
    const bytes = invalid.buffer.slice(
      invalid.byteOffset,
      invalid.byteOffset + invalid.byteLength,
    );

    await expectFileError(
      createFile("invalid.fit", bytes),
      /invalid|not a valid|unsupported/i,
    );
  });

  it("explains a corrupt FIT checksum without publishing an activity", async () => {
    const valid = await loadFixture("valid-activity.fit");
    const bytes = await valid.arrayBuffer();
    const corrupted = bytes.slice(0);
    const view = new DataView(corrupted);
    const checksumByte = corrupted.byteLength - 1;
    view.setUint8(checksumByte, view.getUint8(checksumByte) ^ 0xff);

    await expectFileError(
      createFile("corrupt.fit", corrupted),
      /corrupt|integrity/i,
    );
  });

  it("loads an activity without speed and warns when speed is selected", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), await loadFixture("no-speed.fit"));
    await screen.findByText("no-speed.fit", { exact: true });
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
    const axes = await screen.findByRole("dialog", { name: "Axis Values" });
    await user.selectOptions(within(axes).getByRole("combobox", { name: "Horiz." }), "timestamp");
    await user.selectOptions(within(axes).getByRole("combobox", { name: "Vert." }), "speed");
    await user.click(within(axes).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Activity warnings" }))
      .toHaveAccessibleDescription(/no usable data for speed/i);
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("loads a real replacement without speed, warns for the old pair, and permits a compatible pair", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await user.upload((await screen.findByLabelText("Activity file")), await loadFixture("valid-activity.fit"));
    await screen.findByText("valid-activity.fit", { exact: true });
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
    let axes = await screen.findByRole("dialog", { name: "Axis Values" });
    await user.selectOptions(within(axes).getByRole("combobox", { name: "Horiz." }), "timestamp");
    await user.selectOptions(within(axes).getByRole("combobox", { name: "Vert." }), "speed");
    await user.click(within(axes).getByRole("button", { name: "Save" }));
    await screen.findByRole("figure", { name: "Chart for valid-activity.fit" });

    await user.upload((await screen.findByLabelText("Activity file")), await loadFixture("no-speed.fit"));
    await screen.findByText("no-speed.fit", { exact: true });
    expect(await screen.findByRole("button", { name: "Activity warnings" }))
      .toHaveAccessibleDescription(/no usable data for speed/i);
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
    axes = await screen.findByRole("dialog", { name: "Axis Values" });
    expect(within(axes).getByRole("combobox", { name: "Horiz." })).toHaveValue("timestamp");
    expect(within(axes).getByRole("combobox", { name: "Vert." })).toHaveValue("speed");
    await user.selectOptions(within(axes).getByRole("combobox", { name: "Vert." }), "timestamp");
    await user.click(within(axes).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("figure", { name: "Chart for no-speed.fit" })).toBeInTheDocument();
  });

  it("explains recoverable file read failures", async () => {
    const file = createFile("unreadable.fit", new ArrayBuffer(16));
    Object.defineProperty(file, "arrayBuffer", {
      value: vi.fn().mockRejectedValue(new Error("Operating system read error")),
    });

    await expectFileError(file, /could not be read.*try again/i);
  });

  it("retains and identifies the previous activity after a GPX replacement fails", async () => {
    const user = userEvent.setup();
    const valid = await loadFixture("valid-activity.fit");
    const gpx = await loadFixture("unsupported.gpx");

    render(<ActivityScreen />);

    await user.upload((await screen.findByLabelText("Activity file")), valid);
    expect(await screen.findByText(valid.name, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();

    await user.upload((await screen.findByLabelText("Activity file")), gpx);

    const dialog = await screen.findByRole("alertdialog", {
      name: "Activity import failed",
    });
    expect(
      within(dialog).getByText(/only FIT files are supported.*choose a FIT file/i),
    ).toBeInTheDocument();
    expect(screen.getByText(valid.name, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();

    await user.keyboard("{Tab}");
    expect(
      within(dialog).getByRole("button", { name: "Dismiss" }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect((await screen.findByLabelText("Activity file"))).toHaveFocus();
    expect(screen.getByText(valid.name, { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
  });

  it.each(["read", "parse"] as const)(
    "preserves the successful source and chart after a replacement %s failure and permits retry",
    async (failure) => {
      const user = userEvent.setup();
      const parseRealFit = fitActivity.parseFitActivity;
      vi.spyOn(fitActivity, "parseFitActivity").mockImplementation(async (fileName, bytes) => ({
        ...await parseRealFit(fileName, bytes),
        records: [{
          recordIndex: 0,
          fields: {
            distance: { kind: "number", value: 10, unit: "m" },
            enhanced_speed: { kind: "number", value: 4, unit: "m/s" },
          },
        }],
      }));
      const valid = await loadFixture("valid-activity.fit");
      render(<ActivityScreen />);
      await user.upload((await screen.findByLabelText("Activity file")), valid);
      await screen.findByText(valid.name, { exact: true });

      await user.click(screen.getByRole("button", { name: "Options" }));
      await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
      const axes = await screen.findByRole("dialog", { name: "Axis Values" });
      await user.selectOptions(within(axes).getByRole("combobox", { name: "Horiz." }), "distance");
      await user.selectOptions(within(axes).getByRole("combobox", { name: "Vert." }), "enhanced_speed");
      await user.click(within(axes).getByRole("button", { name: "Save" }));
      const chart = await screen.findByRole("figure", { name: `Chart for ${valid.name}` });
      const selection = chart.getAttribute("data-selection");
      const points = chart.getAttribute("data-points");
      expect(JSON.parse(selection ?? "null")).toEqual({
        horizontalDataField: "distance", verticalDataField: "enhanced_speed",
      });
      expect(JSON.parse(points ?? "null")).toMatchObject([{
        horizontalValue: { kind: "number", value: 10 },
        verticalValue: { kind: "number", value: 4 },
      }]);

      const bad = createFile("replacement.fit", new TextEncoder().encode("invalid FIT").buffer);
      if (failure === "read") Object.defineProperty(bad, "arrayBuffer", {
        value: vi.fn().mockRejectedValue(new Error("Operating system read error")),
      });
      await user.upload((await screen.findByLabelText("Activity file")), bad);
      const error = await screen.findByRole("alertdialog", { name: "Activity import failed" });
      expect(error).toHaveTextContent(failure === "read" ? /could not be read.*try again/i : /invalid|not a valid/i);
      expect(screen.getByText(valid.name, { exact: true })).toBeInTheDocument();
      const retained = screen.getByRole("figure", { name: `Chart for ${valid.name}` });
      expect(retained).toHaveAttribute("data-selection", selection);
      expect(retained).toHaveAttribute("data-points", points);

      await user.click(within(error).getByRole("button", { name: "Dismiss" }));
      const retry = new File([await valid.arrayBuffer()], "retry.fit");
      await user.upload((await screen.findByLabelText("Activity file")), retry);
      const retried = await screen.findByRole("figure", { name: "Chart for retry.fit" });
      expect(screen.getByText("retry.fit", { exact: true })).toBeInTheDocument();
      expect(retried).toHaveAttribute("data-selection", selection);
      expect(retried).toHaveAttribute("data-points", points);
    },
  );
});
