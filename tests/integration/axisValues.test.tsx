import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import { HORIZONTAL_AXIS_FIELDS, VERTICAL_AXIS_FIELDS } from "../../src/domain/axisFields.ts";

async function loadActivityFile(name: string): Promise<File> {
  const contents = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const buffer = new ArrayBuffer(contents.byteLength);
  new Uint8Array(buffer).set(contents);
  return new File([buffer], name, { type: "application/octet-stream" });
}

async function openOptions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Options" }));
  return screen.getByRole("menu");
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: false, panels: [] })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Axis Values dialog", () => {
  it("plots derived elapsed time on either axis for a FIT file without a course-relative field", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload(screen.getByLabelText("Activity file"), await loadActivityFile("recorded-pause.fit"));
    await screen.findByText("recorded-pause.fit", { exact: true });

    for (const [horizontal, vertical, title, chartName] of [
      ["time_from_course", "speed", "Speed / Elapsed time (derived)",
        "Elapsed time (derived) (s) versus Speed (m/s): recorded-pause.fit"],
      ["timestamp", "time_from_course", "Elapsed time (derived) / Record timestamp (raw)",
        "Record timestamp (raw) versus Elapsed time (derived) (s): recorded-pause.fit"],
    ]) {
      const menu = await openOptions(user);
      await user.click(within(menu).getByRole("menuitem", { name: "Axis Values" }));
      const dialog = screen.getByRole("dialog", { name: "Axis Values" });
      await user.selectOptions(within(dialog).getByRole("combobox", { name: "Horiz." }), horizontal);
      await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), vertical);
      await user.click(within(dialog).getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("figure", { name: chartName })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
  });

  it("keeps the complete labeled and grouped inventories for sources with and without speed", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());

    for (const fileName of ["no-speed.fit", "recorded-zero.fit"]) {
      await user.upload(screen.getByLabelText("Activity file"), await loadActivityFile(fileName));
      await screen.findByText(fileName, { exact: true });
      const menu = await openOptions(user);
      await user.click(within(menu).getByRole("menuitem", { name: "Axis Values" }));
      const dialog = await screen.findByRole("dialog", { name: "Axis Values" });
      const horizontal = within(dialog).getByRole("combobox", { name: "Horiz." });
      const vertical = within(dialog).getByRole("combobox", { name: "Vert." });
      const optionDetails = (select: HTMLElement) =>
        within(select).getAllByRole("option").slice(1).map((option) => ({
          value: (option as HTMLOptionElement).value,
          text: option.textContent,
          disabled: (option as HTMLOptionElement).disabled,
        }));
      const expectedOptions = (fields: typeof HORIZONTAL_AXIS_FIELDS | typeof VERTICAL_AXIS_FIELDS) =>
        fields.map(({ id, label, unit }) => ({
          value: id,
          text: `${label}${unit ? ` (${unit})` : ""}`,
          disabled: false,
        }));

      expect(optionDetails(horizontal)).toEqual(expectedOptions(HORIZONTAL_AXIS_FIELDS));
      expect(optionDetails(vertical)).toEqual(expectedOptions(VERTICAL_AXIS_FIELDS));
      const groups = within(vertical).getAllByRole("group");
      expect(groups.map((group) => group.getAttribute("label"))).toEqual([
        "Time, position and movement",
        "Cycling, sensors and physiological data",
        "Running, swimming, e-bike and other sport-specific fields",
      ]);
      for (const group of groups) {
        const category = group.getAttribute("label");
        expect(within(group).getAllByRole("option").map((option) => (option as HTMLOptionElement).value))
          .toEqual(VERTICAL_AXIS_FIELDS.filter((field) => field.category === category).map((field) => field.id));
      }
      expect(within(vertical).getByRole("option", { name: "Speed (m/s)" })).toBeEnabled();
      await user.click(within(dialog).getByRole("button", { name: "X" }));
    }
  });

  it("places the file-dependent action correctly and supports accessible draft and cancel behavior", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());

    const initialMenu = await openOptions(user);
    const initialItems = within(initialMenu).getAllByRole("menuitem");
    expect(initialItems.map((item) => item.textContent)).toEqual([
      "Open file picker", "Axis Values", "Edit title", "Save",
    ]);
    expect(within(initialMenu).getByRole("menuitem", { name: "Axis Values" })).toBeDisabled();
    await user.keyboard("{Escape}");

    const file = await loadActivityFile("valid-activity.fit");
    await user.upload(screen.getByLabelText("Activity file"), file);
    expect(await screen.findByText(file.name, { exact: true })).toBeInTheDocument();

    const loadedMenu = await openOptions(user);
    expect(within(loadedMenu).getByRole("menuitem", { name: "Axis Values" })).toBeEnabled();
    await user.click(within(loadedMenu).getByRole("menuitem", { name: "Axis Values" }));

    const dialog = await screen.findByRole("dialog", { name: "Axis Values" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const closeButton = within(dialog).getByRole("button", { name: "X" });
    expect(closeButton).toHaveFocus();
    const horizontal = within(dialog).getByRole("combobox", { name: "Horiz." });
    const vertical = within(dialog).getByRole("combobox", { name: "Vert." });
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(vertical).toHaveFocus();
    await user.tab();
    expect(closeButton).toHaveFocus();

    const chartBeforeDraft = screen.queryByRole("figure");
    await user.selectOptions(horizontal, "distance");
    expect(save).toBeDisabled();
    await user.selectOptions(vertical, "enhanced_speed");
    expect(save).toBeEnabled();
    expect(screen.queryByRole("figure")).toBe(chartBeforeDraft);

    await user.click(within(dialog).getByRole("button", { name: "X" }));
    expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Options" })).toHaveFocus();

    await openOptions(user);
    await user.click(screen.getByRole("menuitem", { name: "Axis Values" }));
    const reopened = await screen.findByRole("dialog", { name: "Axis Values" });
    expect(within(reopened).getByRole("combobox", { name: "Horiz." })).toHaveValue("");
    expect(within(reopened).getByRole("combobox", { name: "Vert." })).toHaveValue("");
    expect(within(reopened).getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.queryByRole("figure")).toBe(chartBeforeDraft);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Options" })).toHaveFocus();
  });
});
