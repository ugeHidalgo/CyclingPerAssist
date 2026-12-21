import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityScreen } from "../../src/app/ActivityScreen.tsx";

const id = "00000000-0000-4000-8000-000000000001";
const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";
const saved = {
  id, revision, ownerId: "default", title: "Saved", x: 10, y: 10, width: 300, height: 200,
  horizontalDataField: null, verticalDataField: null, source: null,
};

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("safe panel deletion (T037)", () => {
  it("cancels then deletes only the selected unsaved panel", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ initialized: true, panels: [] })));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("menubar");
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole("menuitem", { name: /^Data Panel$/ }));
      await user.click(screen.getByRole("menuitem", { name: "Add" }));
    }
    await user.click(screen.getByRole("button", { name: "Delete Panel 2" }));
    let dialog = screen.getByRole("dialog", { name: "Delete Panel 2" });
    expect(within(dialog).getByText(/unsaved changes/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getAllByRole("region", { name: "Data Panel" })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Delete Panel 2" }));
    dialog = screen.getByRole("dialog", { name: "Delete Panel 2" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(screen.getAllByRole("region", { name: "Data Panel" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Delete Panel 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /^Data Panel$/ }));
    expect(screen.getByRole("menuitem", { name: "Bring Front" })).toBeDisabled();
  });

  it("retains a saved panel on uncertain outcome and retries the same operation", async () => {
    let present = true;
    let attempts = 0;
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        calls.push(String((init.headers as Record<string, string>)["Idempotency-Key"]));
        if (++attempts === 1) throw new Error("lost response");
        present = false;
        return new Response(null, { status: 204 });
      }
      return Response.json({ initialized: true, panels: present ? [saved] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/could not be confirmed/i);
    expect(screen.getByRole("heading", { name: "Saved", hidden: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Saved" })).not.toBeInTheDocument());
    expect(calls).toHaveLength(2);
    expect(calls[0]).toBe(calls[1]);
  });

  it("retains the panel when reconciliation fails and retries the authoritative read", async () => {
    let reads = 0;
    let deletes = 0;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        deletes++;
        return new Response(null, { status: 204 });
      }
      if (++reads === 2) throw new Error("offline");
      return Response.json({ initialized: true, panels: reads === 1 ? [saved] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/could not be confirmed/i);
    expect(screen.getByRole("heading", { name: "Saved", hidden: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Saved" })).not.toBeInTheDocument());
    expect(deletes).toBe(1);
    expect(reads).toBe(3);
  });

  it("retains a panel after a definite rejection and requires confirmation for a new operation", async () => {
    let present = true;
    const keys: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        keys.push(String((init.headers as Record<string, string>)["Idempotency-Key"]));
        if (keys.length === 1) return Response.json({ title: "Rejected" }, { status: 400 });
        present = false;
        return new Response(null, { status: 204 });
      }
      return Response.json({ initialized: true, panels: present ? [saved] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/deletion was rejected/i);
    expect(screen.getByRole("heading", { name: "Saved", hidden: true })).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Saved" })).not.toBeInTheDocument());
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("preserves local edits on conflict and requires a fresh delete confirmation", async () => {
    const newRevision = "3025f311-04d9-4c5d-b58b-5daa1f82a075";
    let remote: typeof saved | null = saved;
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        calls.push(String((init.headers as Record<string, string>)["If-Match"]));
        if (calls.length === 1) {
          remote = { ...saved, revision: newRevision, title: "Remote" };
          return new Response(null, { status: 412 });
        }
        remote = null;
        return new Response(null, { status: 204 });
      }
      return Response.json({ initialized: true, panels: remote ? [remote] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Edit title" }));
    await user.clear(within(panel).getByRole("textbox", { name: "Data panel title" }));
    await user.type(within(panel).getByRole("textbox", { name: "Data panel title" }), "Local");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    const conflict = await screen.findByRole("dialog", { name: "Panel conflict" });
    await user.click(within(conflict).getByRole("button", { name: "Keep local changes" }));
    expect(screen.getByRole("heading", { name: "Local" })).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Local" })).not.toBeInTheDocument());
    expect(calls).toEqual([`"${saved.revision}"`, `"${newRevision}"`]);
  });

  it("accepts the server snapshot only after confirming discard of local edits", async () => {
    let remote = saved;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        remote = { ...saved, revision: "3025f311-04d9-4c5d-b58b-5daa1f82a075", title: "Remote" };
        return new Response(null, { status: 412 });
      }
      return Response.json({ initialized: true, panels: [remote] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(panel).getByRole("textbox", { name: "Data panel title" }), " draft");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    const conflict = await screen.findByRole("dialog", { name: "Panel conflict" });
    await user.click(within(conflict).getByRole("button", { name: "Accept server state" }));
    await user.click(within(conflict).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("heading", { name: "Remote" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Saved draft" })).not.toBeInTheDocument();
  });

  it("recovers an uncertain deletion after reload with its local snapshot and original key", async () => {
    let deleteCount = 0;
    const keys: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        keys.push(String((init.headers as Record<string, string>)["Idempotency-Key"]));
        if (++deleteCount < 3) throw new Error("offline");
        return new Response(null, { status: 204 });
      }
      return Response.json({ initialized: true, panels: deleteCount ? [] : [saved] });
    }));
    const user = userEvent.setup();
    const first = render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/could not be confirmed/i);
    first.unmount();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Saved" })).not.toBeInTheDocument());
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    expect(localStorage.length).toBe(0);
  });

  it("retains the dirty baseline after reload before accepting a remote deletion", async () => {
    let attempts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        if (++attempts === 1) throw new Error("offline");
        return new Response(null, { status: 404 });
      }
      return Response.json({ initialized: true, panels: attempts ? [] : [saved] });
    }));
    const user = userEvent.setup();
    const first = render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(panel).getByRole("textbox", { name: "Data panel title" }), " draft");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/could not be confirmed/i);
    first.unmount();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved draft" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    const conflict = screen.getByRole("dialog", { name: "Panel conflict" });
    await user.click(within(conflict).getByRole("button", { name: "Accept server state" }));
    expect(within(conflict).getByText(/discard your unsaved changes/i)).toBeInTheDocument();
    await user.click(within(conflict).getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: "Saved draft" })).toBeInTheDocument();
  });

  it("keeps a remotely deleted panel as a new unsaved panel with a new label", async () => {
    let present = true;
    let newId: string | null = null;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        present = false;
        return new Response(null, { status: 404 });
      }
      if (init?.method === "PUT") {
        newId = String(input).split("/").pop() ?? null;
        return new Response(null, { status: 204, headers: { "Panel-Revision": revision } });
      }
      return Response.json({ initialized: true, panels: present ? [saved] : newId ? [{ ...saved, id: newId }] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    await screen.findByRole("heading", { name: "Saved" });
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Panel conflict" }))
      .getByRole("button", { name: "Keep local changes" }));
    expect(screen.getByRole("heading", { name: "Saved" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Panel 2" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Panel 2" }));
    expect(within(screen.getByRole("dialog", { name: "Delete Panel 2" })).getByText(/unsaved changes/i)).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 2" })).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Options" }));
    await user.click(screen.getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    await waitFor(() => expect(newId).not.toBeNull());
    expect(newId).not.toBe(id);
  });

  it("resolves a stale save before permitting a new deletion", async () => {
    const newRevision = "3025f311-04d9-4c5d-b58b-5daa1f82a075";
    let remote: typeof saved | null = saved;
    const deletes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") {
        remote = { ...saved, revision: newRevision, title: "Remote" };
        return Response.json({ title: "Conflict" }, { status: 412 });
      }
      if (init?.method === "DELETE") {
        deletes.push(String((init.headers as Record<string, string>)["If-Match"]));
        remote = null;
        return new Response(null, { status: 204 });
      }
      return Response.json({ initialized: true, panels: remote ? [remote] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Edit title" }));
    await user.clear(within(panel).getByRole("textbox", { name: "Data panel title" }));
    await user.type(within(panel).getByRole("textbox", { name: "Data panel title" }), "Local");
    await user.keyboard("{Enter}");
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Panel conflict" }))
      .getByRole("button", { name: "Keep local changes" }));
    expect(screen.getByRole("heading", { name: "Local" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Local" })).not.toBeInTheDocument());
    expect(deletes).toEqual([`"${newRevision}"`]);
  });

  it("requires explicit discard before accepting remote deletion", async () => {
    let remote: typeof saved | null = saved;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        remote = null;
        return new Response(null, { status: 404 });
      }
      return Response.json({ initialized: true, panels: remote ? [remote] : [] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(panel).getByRole("textbox", { name: "Data panel title" }), " draft");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    const conflict = await screen.findByRole("dialog", { name: "Panel conflict" });
    await user.click(within(conflict).getByRole("button", { name: "Accept server state" }));
    expect(within(conflict).getByText(/discard your unsaved changes/i)).toBeInTheDocument();
    await user.click(within(conflict).getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: "Saved draft" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Panel conflict" })).getByRole("button", { name: "Accept server state" }));
    await user.click(within(screen.getByRole("dialog", { name: "Panel conflict" })).getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByRole("heading", { name: "Saved draft" })).not.toBeInTheDocument();
  });

  it("blocks deletion while an earlier save has an unknown outcome", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PUT") throw new Error("offline");
      if (init?.method === "DELETE") throw new Error("Deletion must not be sent");
      return Response.json({ initialized: true, panels: [saved] });
    }));
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const panel = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(within(panel).getByRole("button", { name: "Options" }));
    await user.click(within(panel).getByRole("menuitem", { name: "Save" }));
    await user.click(within(screen.getByRole("dialog", { name: "Save panel setup" })).getByRole("button", { name: "Confirm save" }));
    const error = await screen.findByRole("alertdialog", { name: "Panel setup could not be saved" });
    await user.click(within(error).getByRole("button", { name: "Dismiss" }));
    await user.click(screen.getByRole("button", { name: "Delete Panel 1" }));
    expect(await screen.findByRole("alertdialog", { name: "Pending operation requires recovery" })).toBeInTheDocument();
  });

  it("blocks saving a panel with an unresolved deletion while leaving another panel usable", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") throw new Error("offline");
      if (init?.method === "PUT") throw new Error("Save must not be sent");
      return Response.json({ initialized: true, panels: [saved] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ActivityScreen />);
    const first = await screen.findByRole("region", { name: "Data Panel" });
    await user.click(screen.getByRole("menuitem", { name: /^Data Panel$/ }));
    await user.click(screen.getByRole("menuitem", { name: "Add" }));
    await user.click(within(first).getByRole("button", { name: "Delete Panel 1" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Delete" }));
    await screen.findByText(/could not be confirmed/i);
    await user.click(within(screen.getByRole("dialog", { name: "Delete Panel 1" })).getByRole("button", { name: "Cancel" }));
    const second = screen.getByRole("button", { name: "Delete Panel 2" }).closest("section")!;
    await user.click(within(second).getByRole("button", { name: "Options" }));
    await user.click(within(second).getByRole("menuitem", { name: "Edit title" }));
    await user.type(within(second).getByRole("textbox", { name: "Data panel title" }), "Other panel");
    await user.keyboard("{Enter}");
    await user.click(within(first).getByRole("button", { name: "Options" }));
    await user.click(within(first).getByRole("menuitem", { name: "Save" }));
    expect(await screen.findByRole("alertdialog", { name: "Pending operation requires recovery" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
    expect(within(second).getByRole("heading", { name: "Other panel", hidden: true })).toBeInTheDocument();
  });
});
