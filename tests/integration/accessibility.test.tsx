import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";
import { ActivityImportError } from "../../src/domain/importError.ts";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { AxisValuesDialog } from "../../src/components/DataPanel/AxisValuesDialog.tsx";
import type { SelectedActivity } from "../../src/domain/activity.ts";
import "../../src/styles/theme.css";

vi.mock("../../src/adapters/fitActivity.ts", () => ({
  parseFitActivity: vi.fn(),
}));

function contrastRatio(foreground: string, background: string): number {
  function luminance(color: string): number {
    const variable = color.match(/^var\((--[^)]+)\)$/)?.[1];
    const resolvedColor = variable
      ? getComputedStyle(document.documentElement)
          .getPropertyValue(variable)
          .trim()
      : color;
    const hex = resolvedColor.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
    const channels = hex
      ? (hex.length === 3
          ? [...hex].map((channel) => Number.parseInt(channel + channel, 16))
          : [0, 2, 4].map((index) =>
              Number.parseInt(hex.slice(index, index + 2), 16),
            ))
      : resolvedColor.match(/\d+(?:\.\d+)?/g)?.slice(0, 3).map(Number);
    if (!channels || channels.length !== 3) {
      throw new Error(`Unsupported computed color: ${color}`);
    }

    const [red, green, blue] = channels.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  const luminances = [
    luminance(foreground),
    luminance(background),
  ].sort((left, right) => right - left);

  return (luminances[0] + 0.05) / (luminances[1] + 0.05);
}

beforeEach(() => {
  vi.mocked(parseFitActivity).mockReset();
  vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
    init?.method === "PUT"
      ? Response.json({
          ...JSON.parse(String(init.body)), id: "eb31099b-1c01-4739-8414-371166d52a48", ownerId: "default",
        })
      : Response.json({ initialized: false, panels: [] })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("activity screen accessibility", () => {
  it("supports keyboard navigation and activation in Axis Values, containing and restoring focus", async () => {
    const user = userEvent.setup();
    vi.mocked(parseFitActivity).mockResolvedValue({
      fileName: "keyboard.fit",
      startTime: new Date("2024-01-01T00:00:00Z"),
      startTimeSource: "activity",
      observations: [],
      records: [{
        recordIndex: 0,
        fields: {
          timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00Z") },
          speed: { kind: "number", value: 4, unit: "m/s" },
        },
      }],
      pauseIntervals: [],
      warnings: [],
    });
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    await waitFor(() => expect(screen.queryByText("Loading panel setup...")).not.toBeInTheDocument());
    await user.upload((await screen.findByLabelText("Activity file")), new File(["FIT"], "keyboard.fit"));
    await screen.findByText("keyboard.fit", { exact: true });

    const options = screen.getByRole("button", { name: "Options" });
    options.focus();
    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Axis Values" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const close = within(dialog).getByRole("button", { name: "X" });
    const horizontal = within(dialog).getByRole("combobox", { name: "Horiz." });
    const vertical = within(dialog).getByRole("combobox", { name: "Vert." });
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(close).toHaveFocus();
    expect(save).toBeDisabled();
    await user.tab({ shift: true });
    expect(vertical).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(horizontal).toHaveFocus();
    await user.selectOptions(horizontal, "timestamp");
    await user.tab();
    expect(vertical).toHaveFocus();
    await user.selectOptions(vertical, "speed");
    expect(save).toBeEnabled();
    await user.tab();
    expect(save).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(save).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Speed / Record timestamp (raw)" })).toBeVisible();
    expect(getComputedStyle(document.querySelector(".data-panel__title")!).height).toBe("25px");
    expect(getComputedStyle(screen.getByRole("region", { name: "Panel options" })).height).toBe("40px");
    expect(options).toHaveFocus();

    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(await screen.findByRole("dialog", { name: "Axis Values" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "X" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument();
    expect(options).toHaveFocus();
    await user.keyboard("{Enter}{ArrowDown}{Enter}{Escape}");
    expect(screen.queryByRole("dialog", { name: "Axis Values" })).not.toBeInTheDocument();
    expect(options).toHaveFocus();
  });

  it("announces a pending axis save and restores controls when it ends", async () => {
    const user = userEvent.setup();
    let finish!: (value: boolean) => void;
    const pending = new Promise<boolean>((resolve) => { finish = resolve; });
    const onSave = vi.fn(() => pending);
    const onClose = vi.fn();
    const { rerender } = render(<AxisValuesDialog
      selection={{ horizontalDataField: "timestamp", verticalDataField: "speed" }}
      busy={false}
      errorMessage={null}
      onSave={onSave}
      onClose={onClose}
    />);
    const dialog = screen.getByRole("dialog", { name: "Axis Values" });
    const close = within(dialog).getByRole("button", { name: "X" });
    await user.tab({ shift: true });
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onSave).toHaveBeenCalledWith({ horizontalDataField: "timestamp", verticalDataField: "speed" });
    expect(dialog).toHaveAttribute("aria-busy", "true");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Refreshing chart...");
    expect(within(dialog).getByRole("combobox", { name: "Horiz." })).toBeDisabled();
    expect(within(dialog).getByRole("combobox", { name: "Vert." })).toBeDisabled();
    expect(save).toBeDisabled();
    expect(close).toHaveAttribute("aria-disabled", "true");
    expect(close).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => { finish(false); await pending; });
    expect(dialog).toHaveAttribute("aria-busy", "false");
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    expect(save).toBeEnabled();
    expect(close).toHaveAttribute("aria-disabled", "false");

    rerender(<AxisValuesDialog
      selection={{ horizontalDataField: "timestamp", verticalDataField: "speed" }}
      busy={false}
      errorMessage="Chart refresh failed. Retry."
      onSave={onSave}
      onClose={onClose}
    />);
    close.focus();
    await user.tab();
    expect(within(dialog).getByRole("combobox", { name: "Horiz." })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("combobox", { name: "Vert." })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "Retry chart refresh" })).toHaveFocus();
    await user.tab();
    expect(save).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });

  it("offers a keyboard-accessible retry after an unexpected dialog save failure", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn()
      .mockRejectedValueOnce(new Error("Projection failed"))
      .mockResolvedValueOnce(true);
    const onClose = vi.fn();
    render(<AxisValuesDialog
      selection={{ horizontalDataField: "timestamp", verticalDataField: "speed" }}
      busy={false}
      errorMessage={null}
      onSave={onSave}
      onClose={onClose}
    />);
    const dialog = screen.getByRole("dialog", { name: "Axis Values" });
    await user.tab({ shift: true });
    await user.keyboard("{Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Projection failed");
    const retry = within(dialog).getByRole("button", { name: "Retry chart refresh" });
    expect(retry).toBeEnabled();
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(retry).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("disables retry when the axis draft is incomplete", async () => {
    const user = userEvent.setup();
    render(<AxisValuesDialog
      selection={{ horizontalDataField: "timestamp", verticalDataField: null }}
      busy={false}
      errorMessage="Chart refresh failed. Retry."
      onSave={vi.fn()}
      onClose={vi.fn()}
    />);
    const dialog = screen.getByRole("dialog", { name: "Axis Values" });
    const retry = within(dialog).getByRole("button", { name: "Retry chart refresh" });
    expect(retry).toBeDisabled();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Vert." }), "speed");
    expect(retry).toBeEnabled();
  });

  it("operates the workspace menus by keyboard and toggles the Data Area grid", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });
    const menu = screen.getByRole("menubar", { name: "Area Data Title" });
    const triggers = screen.getAllByRole("menuitem", { expanded: false });
    expect(triggers.map((item) => item.textContent)).toEqual(["Cycling Performance", "Data Panel", "View"]);
    expect(menu).toContainElement(triggers[0]);
    await user.tab();
    expect(triggers[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    const about = screen.getByRole("menuitem", { name: "About Cycling Performance Assistant" });
    expect(about).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "Cycling Performance Assistant" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Created by Eugenio Hidalgo")).toBeInTheDocument();
    expect(screen.getByText("ugeHidalgo@gmail.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Tab}{Shift>}{Tab}{/Shift}");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(triggers[0]).toHaveFocus();
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Add" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(triggers[1]).toHaveFocus();
    await user.keyboard("{ArrowRight}{Enter}");
    const grid = screen.getByRole("menuitemcheckbox", { name: "Data Area Grid" });
    expect(grid).toHaveAttribute("aria-checked", "false");
    expect(grid).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(triggers[2]).toHaveFocus();
    expect(document.querySelector(".data-area")).toHaveClass("data-area--grid");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menuitemcheckbox", { name: "Data Area Grid" })).toHaveAttribute("aria-checked", "true");
    await user.keyboard(" ");
    expect(document.querySelector(".data-area")).not.toHaveClass("data-area--grid");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("No file selected")).toBeInTheDocument();
  });

  it("shows options in the required order and operates them from the keyboard", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    const options = screen.getByRole("button", { name: "Options" });
    options.focus();
    await user.keyboard("{Enter}");

    const menuItems = screen.getAllByRole("menuitem");
    expect(menuItems.filter((item) => item.closest('[role="menu"]')).map((item) => item.textContent)).toEqual([
      "Open file picker",
      "Axis Values",
      "Edit title",
      "Save",
    ]);

    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(await screen.findByRole("textbox", { name: "Data panel title" })).toHaveFocus();
  });

  it("supports menu arrow, Home, End, Escape, and Space keyboard operation", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    const options = screen.getByRole("button", { name: "Options" });
    options.focus();
    await user.keyboard(" ");

    expect(screen.getByRole("menuitem", { name: "Open file picker" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("menuitem", { name: "Save" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("menuitem", { name: "Open file picker" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Edit title" })).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(options).toHaveFocus();
  });

  it("highlights only the focused menu option without an outside outline", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    screen.getByRole("button", { name: "Options" }).focus();
    await user.keyboard("{Enter}");
    const first = screen.getByRole("menuitem", { name: "Open file picker" });
    const second = screen.getByRole("menuitem", { name: "Edit title" });
    const focusedStyle = getComputedStyle(first);
    expect(first).toHaveFocus();
    expect(focusedStyle.backgroundColor).not.toBe(
      getComputedStyle(second).backgroundColor,
    );
    expect(focusedStyle.outline).toBe("none");
    expect(contrastRatio(focusedStyle.color, focusedStyle.backgroundColor))
      .toBeGreaterThanOrEqual(4.5);
  });

  it("opens and confirms the Save dialog with the keyboard", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    const options = screen.getByRole("button", { name: "Options" });
    options.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    const dialog = await screen.findByRole("dialog", {
      name: "Save panel setup",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    const confirm = screen.getByRole("button", { name: "Confirm save" });
    expect(confirm).toHaveFocus();
    await user.keyboard("{Enter}");
  });

  it("supports keyboard focus with a visible, high-contrast focus indicator", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    await user.tab();

    expect(screen.getByRole("menuitem", { name: "Cycling Performance" })).toHaveFocus();

    expect(
      contrastRatio(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--color-focus",
        ),
        getComputedStyle(document.documentElement).getPropertyValue(
          "--color-surface",
        ),
      ),
    ).toBeGreaterThanOrEqual(3);
  });

  it("announces loading and import errors with accessible text contrast", async () => {
    const user = userEvent.setup();
    const file = new File(["unsupported"], "unsupported.gpx");
    let rejectImport!: (error: Error) => void;
    const pendingImport = new Promise<SelectedActivity>((_resolve, reject) => {
      rejectImport = reject;
    });
    vi.mocked(parseFitActivity).mockReturnValue(pendingImport);

    render(<ActivityScreen />);
    await screen.findByRole("button", { name: "Options" });

    const fileInput = (await screen.findByLabelText("Activity file"));
    expect(fileInput).toHaveAttribute("type", "file");
    await user.upload(fileInput, file);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/validating/i);
    expect(
      contrastRatio(
        getComputedStyle(status).color,
        getComputedStyle(status).backgroundColor,
      ),
    ).toBeGreaterThanOrEqual(4.5);

    rejectImport(new ActivityImportError("gpx"));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Activity import failed",
    });
    expect(dialog).toHaveAccessibleDescription(
      /only FIT files are supported/i,
    );
    expect(screen.getByRole("button", { name: "Dismiss" })).toHaveFocus();
    const errorMessage = screen.getByText(
      /only FIT files are supported/i,
    );
    expect(
      contrastRatio(
        getComputedStyle(errorMessage).color,
        getComputedStyle(errorMessage).backgroundColor,
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
