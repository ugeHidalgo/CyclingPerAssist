import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";

const row = {
  ownerId: "default", revision: "3025f311-04d9-4c5d-b58b-5daa1f82a074",
  title: "Duplicate", x: 100, y: 100, width: 300, height: 200,
  horizontalDataField: null, verticalDataField: null, source: null,
};

async function menu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("menuitem", { name: /^Data Panel$/ }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    initialized: true,
    panels: [
      { ...row, id: "00000000-0000-4000-8000-000000000001" },
      { ...row, id: "00000000-0000-4000-8000-000000000002" },
    ],
  })));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("panel list (T028)", () => {
  it("lists duplicate, blank and unsaved panels; cancel preserves order and selecting brings one forward", async () => {
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findAllByRole("heading", { name: "Duplicate" });
    await menu(user);
    expect(screen.getByRole("menuitem", { name: "Bring Front" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Send Back" })).toBeDisabled();
    await user.click(screen.getByRole("menuitem", { name: /^Add$/ }));
    const newPanel = screen.getAllByRole("region", { name: "Data Panel" })[2];
    await user.click(within(newPanel).getByRole("button", { name: "Options" }));
    await user.click(within(newPanel).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(newPanel).getByRole("textbox", { name: "Data panel title" }), "New title");
    await user.keyboard("{Enter}");
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Data Panels$/ }));
    let dialog = screen.getByRole("dialog", { name: "Data Panels" });
    expect(within(dialog).getByRole("button", { name: /Panel 1.*Duplicate/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Panel 2.*Duplicate/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Panel 3.*New title/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Data Panels" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("region", { name: "Data Panel" })[2]).toBe(newPanel);
    expect(newPanel.querySelector(".data-panel__title--selected")).toBeInTheDocument();
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Data Panels$/ }));
    dialog = screen.getByRole("dialog", { name: "Data Panels" });
    await user.click(within(dialog).getByRole("button", { name: /Panel 1.*Duplicate/ }));
    const panels = screen.getAllByRole("region", { name: "Data Panel" });
    expect(panels.at(-1)?.querySelector(".data-panel__title--selected")).toBeInTheDocument();
    expect(within(panels.at(-1)!).getByRole("heading", { name: "Duplicate" })).toBeInTheDocument();
  });

  it("lists blank panels and contains focus until Escape restores the menu", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: true, panels: [] })));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("menubar", { name: "Area Data Title" });
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Add$/ }));
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Data Panels$/ }));
    const dialog = screen.getByRole("dialog", { name: "Data Panels" });
    const entry = within(dialog).getByRole("button", { name: "Panel 1" });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveFocus();
    await user.tab();
    expect(entry).toHaveFocus();
    await user.tab({ shift: true });
    expect(cancel).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Data Panels" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Data Panel$/ })).toHaveFocus();
  });

  it("shows a dismissible empty list", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: true, panels: [] })));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("menubar", { name: "Area Data Title" });
    await menu(user);
    await user.click(screen.getByRole("menuitem", { name: /^Data Panels$/ }));
    const dialog = screen.getByRole("dialog", { name: "Data Panels" });
    expect(within(dialog).getByText(/no data panels/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Data Panels" })).not.toBeInTheDocument();
  });
});
