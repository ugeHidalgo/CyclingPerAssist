import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface PendingMutation {
  operationId: string;
  panelId: string;
  method: "PUT" | "DELETE";
  precondition: string;
  request: Record<string, unknown> | null;
  localSnapshot?: Record<string, unknown>;
  localBaseline?: Record<string, unknown>;
}

interface PendingMutationStore {
  storePendingMutation(operation: PendingMutation): Promise<void>;
  listPendingMutations(): Promise<PendingMutation[]>;
  removePendingMutation(operationId: string): Promise<void>;
}

const modulePath = "../../src/storage/pendingPanelMutations.ts";
const first: PendingMutation = {
  operationId: "c3ee2a3d-7c14-4b48-932e-e4847aa7890c",
  panelId: "eb31099b-1c01-4739-8414-371166d52a48",
  method: "PUT",
  precondition: "*",
  request: {
    title: "Ride", x: 0, y: 0, width: 300, height: 200,
    horizontalDataField: null, verticalDataField: null,
    source: { fileName: "ride.fit", handleId: null },
  },
};
const second: PendingMutation = {
  operationId: "16321d74-387e-4d80-aef6-94b354433ebf",
  panelId: first.panelId,
  method: "DELETE",
  precondition: "\"3025f311-04d9-4c5d-b58b-5daa1f82a074\"",
  request: null,
};

async function store(): Promise<PendingMutationStore> {
  return import(modulePath);
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("pending panel mutation journal (T005)", () => {
  it("persists the exact operation across module reloads and removes it only by operation ID", async () => {
    const journal = await store();
    await Promise.all([journal.storePendingMutation(first), journal.storePendingMutation(second)]);
    vi.resetModules();
    const reopened = await store();
    expect(await reopened.listPendingMutations()).toEqual(expect.arrayContaining([first, second]));
    await reopened.removePendingMutation(first.operationId);
    expect(await reopened.listPendingMutations()).toEqual([second]);
  });

  it("does not overwrite a different operation on the same panel", async () => {
    const journal = await store();
    await journal.storePendingMutation(first);
    await journal.storePendingMutation(second);
    const pending = await journal.listPendingMutations();
    expect(pending).toHaveLength(2);
    expect(pending).toEqual(expect.arrayContaining([first, second]));
  });

  it("surfaces browser storage failures instead of reporting a successful journal write", async () => {
    const journal = await store();
    const unavailable = () => {
      throw new DOMException("Storage unavailable", "QuotaExceededError");
    };
    vi.stubGlobal("localStorage", { getItem: unavailable, setItem: unavailable, removeItem: unavailable });
    vi.stubGlobal("indexedDB", { open: unavailable });
    await expect(journal.storePendingMutation(first)).rejects.toThrow("Storage unavailable");
    await expect(journal.listPendingMutations()).rejects.toThrow("Storage unavailable");
  });

  it("allows metadata-only deletion recovery snapshots and rejects private fields or paths", async () => {
    const journal = await store();
    const metadata = first.request!;
    const deletion = { ...second, localSnapshot: metadata, localBaseline: { ...metadata, title: "Baseline" } };
    await journal.storePendingMutation(deletion);
    expect(await journal.listPendingMutations()).toEqual([deletion]);
    await expect(journal.storePendingMutation({ ...deletion, localSnapshot: { ...metadata, activityBytes: "secret" } }))
      .rejects.toThrow("Invalid pending panel metadata");
    await expect(journal.storePendingMutation({ ...deletion, localBaseline: {
      ...metadata, source: { fileName: "/private/ride.fit", handleId: null },
    } })).rejects.toThrow("Invalid pending panel source");
  });
});
