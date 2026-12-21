import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelSetup } from "../../src/domain/panelSetup.ts";

interface SavedPanelSetup extends PanelSetup {
  readonly id: string;
  readonly ownerId: "default";
}

const apiModulePath = "../../src/services/panelSetupApi.ts";
const domainModulePath = "../../src/domain/panelSetup.ts";
const journalModulePath = "../../src/storage/pendingPanelMutations.ts";
const handleId = "d30a23ec-98fd-4a0a-bd9a-78b327702a70";
const savedId = "eb31099b-1c01-4739-8414-371166d52a48";
const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";
const operation = { operationId: "c3ee2a3d-7c14-4b48-932e-e4847aa7890c", revision: null };
const setup: PanelSetup = {
  title: "Morning ride",
  xPx: 12,
  yPx: 24,
  widthPx: 640,
  heightPx: 320,
  horizontalDataField: "distance",
  verticalDataField: "enhanced_speed",
  source: { fileName: "authorized-activity.fit", handleId },
};
const wireSetup = {
  id: savedId,
  ownerId: "default",
  title: setup.title,
  x: setup.xPx,
  y: setup.yPx,
  width: setup.widthPx,
  height: setup.heightPx,
  horizontalDataField: setup.horizontalDataField,
  verticalDataField: setup.verticalDataField,
  source: setup.source,
};
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("panel setup API contract (T024)", () => {
  it("journals and replays a conditional delete with the same operation identity", async () => {
    const api = await import("../../src/services/panelSetupApi.ts");
    const journal = await import("../../src/storage/pendingPanelMutations.ts");
    const key = crypto.randomUUID();
    fetchMock.mockRejectedValueOnce(new TypeError("Lost response"))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.deletePanelSetup(savedId, key, revision)).rejects.toThrow(/network/i);
    const [pending] = await journal.listPendingMutations();
    expect(pending).toEqual({ operationId: key, panelId: savedId, method: "DELETE", precondition: `"${revision}"`, request: null });
    expect(await api.replayPendingDelete(pending)).toBe(204);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(`/api/v1/panel-setups/${savedId}`);
      expect(init?.method).toBe("DELETE");
      expect(new Headers(init?.headers).get("Idempotency-Key")).toBe(key);
      expect(new Headers(init?.headers).get("If-Match")).toBe(`"${revision}"`);
      expect(init?.body).toBeUndefined();
    }
  });

  it.each([404, 412] as const)("returns delete conflict status %i for reconciliation", async (status) => {
    const api = await import("../../src/services/panelSetupApi.ts");
    fetchMock.mockResolvedValue(new Response(null, { status }));
    expect(await api.deletePanelSetup(savedId, crypto.randomUUID(), revision)).toBe(status);
  });

  it("does not send a deletion when the local journal cannot be written", async () => {
    const api = await import("../../src/services/panelSetupApi.ts");
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); });
    try {
      await expect(api.deletePanelSetup(savedId, crypto.randomUUID(), revision)).rejects.toThrow("storage unavailable");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("uses the same-origin endpoint and rejects a 404 instead of treating it as first use", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json({ title: "Not found" }, { status: 404 }));
    await expect(api.getPanelSetups()).rejects.toThrow();
    const [input, init] = fetchMock.mock.calls[0];
    expect(input).toBe("/api/v1/panel-setups");
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.body).toBeUndefined();
  });

  it("restores the committed identity and maps CSS-pixel fields to the domain model", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json({ initialized: true, panels: [{ ...wireSetup, revision }] }));
    expect((await api.getPanelSetups()).panels).toEqual([{
      ...setup, id: savedId, ownerId: "default", revision,
    }]);
  });

  it("serializes only approved metadata even when the input has runtime and private fields", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(new Response(null, { status: 204, headers: { "Panel-Revision": revision } }));
    const current = {
      ...setup,
      id: "client-must-not-assign-id",
      ownerId: "client-must-not-assign-owner",
      activity: { speedMps: 5.4, elapsedSeconds: 10 },
      file: new File(["private-file-content"], "authorized-activity.fit"),
      path: "/private/activities/authorized-activity.fit",
      source: { ...setup.source, handle: { kind: "file" }, bytes: "private-file-content" },
    };
    expect(await api.savePanelSetup(savedId, current, operation)).toEqual({ revision });
    const [input, init] = fetchMock.mock.calls[0];
    expect(input).toBe(`/api/v1/panel-setups/${savedId}`);
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("Content-Type")).toMatch(/^application\/json/);
    expect(typeof init?.body).toBe("string");
    expect(JSON.parse(String(init?.body))).toEqual({
      title: setup.title, x: 12, y: 24, width: 640, height: 320,
      horizontalDataField: "distance", verticalDataField: "enhanced_speed", source: setup.source,
    });
  });

  it("accepts nullable legacy axes and rejects unknown axis identifiers from the service", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    const response = (panel: object) => Response.json({ initialized: true, panels: [{ ...wireSetup, revision, ...panel }] });
    fetchMock.mockResolvedValue(response({ horizontalDataField: null, verticalDataField: null }));
    expect((await api.getPanelSetups()).panels[0]).toMatchObject({
      horizontalDataField: null, verticalDataField: null,
    });

    fetchMock.mockResolvedValue(response({ horizontalDataField: "position_lat" }));
    await expect(api.getPanelSetups()).rejects.toThrow(/metadata/i);
    fetchMock.mockResolvedValue(response({ verticalDataField: "gps_accuracy" }));
    await expect(api.getPanelSetups()).rejects.toThrow(/metadata/i);
    fetchMock.mockResolvedValue(response({ verticalDataField: "unrecognized_field" }));
    await expect(api.getPanelSetups()).rejects.toThrow(/metadata/i);
  });

  it("rejects invalid axes locally and includes valid nullable axes in the setup payload", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    await expect(api.savePanelSetup(savedId, {
      ...setup, horizontalDataField: "position_lat" as never,
    }, operation)).rejects.toThrow(/metadata/i);
    await expect(api.savePanelSetup(savedId, {
      ...setup, verticalDataField: "gps_accuracy" as never,
    }, operation)).rejects.toThrow(/metadata/i);
    await expect(api.savePanelSetup(savedId, {
      ...setup, horizontalDataField: "unrecognized_field" as never,
    }, operation)).rejects.toThrow(/metadata/i);

    const legacy = { ...setup, horizontalDataField: null, verticalDataField: null };
    fetchMock.mockResolvedValue(new Response(null, { status: 204, headers: { "Panel-Revision": revision } }));
    await api.savePanelSetup(savedId, legacy, operation);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      horizontalDataField: null, verticalDataField: null,
    });
  });

  it("sends null for no source and retains a session-only filename without a handle", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    const blank: PanelSetup = { ...setup, source: { fileName: null, handleId: null } };
    fetchMock.mockResolvedValue(new Response(null, { status: 204, headers: { "Panel-Revision": revision } }));
    await api.savePanelSetup(savedId, blank, operation);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).source).toBeNull();
    fetchMock.mockClear();
    await api.savePanelSetup(savedId, { ...setup, source: { fileName: "ride.fit", handleId: null } },
      { ...operation, operationId: crypto.randomUUID() });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).source).toEqual({
      fileName: "ride.fit", handleId: null,
    });
  });

  it.each([400, 503])("surfaces ProblemDetails for failed saves (%i) instead of returning success", async (status) => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(
      { title: "Setup could not be saved", status, detail: "Please retry the save." },
      { status, headers: { "Content-Type": "application/problem+json" } },
    ));
    await expect(api.savePanelSetup(savedId, setup, operation)).rejects.toThrow(/Setup could not be saved|Please retry/);
  });

  it("does not turn unavailable stores, invalid successful responses or network failures into defaults", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(
      { title: "Setup store unavailable", status: 503 },
      { status: 503, headers: { "Content-Type": "application/problem+json" } },
    ));
    await expect(api.getPanelSetups()).rejects.toThrow(/unavailable/i);
    fetchMock.mockResolvedValue(Response.json({ initialized: true, panels: [{ ...wireSetup, revision, width: 199 }] }));
    await expect(api.getPanelSetups()).rejects.toThrow();
    fetchMock.mockRejectedValue(new TypeError("Network unavailable"));
    await expect(api.savePanelSetup(savedId, setup, operation)).rejects.toThrow(/network|unavailable/i);
  });
});

describe("saved-field dirty comparison (T024)", () => {
  async function isDirty(current: PanelSetup, saved: PanelSetup | null) {
    const domain: { isPanelSetupDirty(current: PanelSetup, saved: PanelSetup | null): boolean } =
      await import(domainModulePath);
    return domain.isPanelSetupDirty(current, saved);
  }

  it("detects first-save changes and clears dirty state when all fields are restored", async () => {
    expect(await isDirty(setup, null)).toBe(true);
    expect(await isDirty({ ...setup, source: { ...setup.source } }, setup)).toBe(false);
    const changed = { ...setup, title: "Changed" };
    expect(await isDirty(changed, setup)).toBe(true);
    expect(await isDirty({ ...changed, title: setup.title }, setup)).toBe(false);
  });

  it.each([
    { title: "Another title" }, { xPx: 13 }, { yPx: 25 }, { widthPx: 641 }, { heightPx: 321 },
    { source: { ...setup.source, fileName: "replacement.fit" } },
    { source: { ...setup.source, handleId: "409af49c-bce7-4dcb-9cf7-59a5bdb19494" } },
  ])("compares each saved field: %j", async (change) => {
    expect(await isDirty({ ...setup, ...change }, setup)).toBe(true);
  });

  it("ignores activity, loading, handle availability and workspace grid state", async () => {
    const runtime = {
      ...setup, loading: true, gridVisible: true,
      activity: { observations: [{ speedMps: 5.4 }] },
      panelSource: { status: "unavailable" },
    };
    expect(await isDirty(runtime, setup)).toBe(false);
  });
});

interface CollectionPanelSetupApi {
  getPanelSetups(): Promise<{ initialized: boolean; panels: Array<SavedPanelSetup & { revision: string }> }>;
  savePanelSetup(
    id: string,
    setup: PanelSetup,
    operation: { operationId: string; revision: string | null },
  ): Promise<{ revision: string }>;
}

describe("panel setup collection API (T005)", () => {
  const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";
  const operationId = "c3ee2a3d-7c14-4b48-932e-e4847aa7890c";
  const collectionPanel = { ...wireSetup, revision };

  it("distinguishes first use from an initialized empty workspace", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValueOnce(Response.json({ initialized: false, panels: [] }));
    fetchMock.mockResolvedValueOnce(Response.json({ initialized: true, panels: [] }));
    expect(await api.getPanelSetups()).toEqual({ initialized: false, panels: [] });
    expect(await api.getPanelSetups()).toEqual({ initialized: true, panels: [] });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/panel-setups");
  });

  it("rejects malformed collections and an empty source filename", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    for (const body of [
      { initialized: false, panels: [collectionPanel] },
      { initialized: true, panels: [{ ...collectionPanel, revision: "invalid" }] },
      { initialized: true, panels: [{ ...collectionPanel, source: { fileName: "", handleId: null } }] },
    ]) {
      fetchMock.mockResolvedValueOnce(Response.json(body));
      await expect(api.getPanelSetups()).rejects.toThrow();
    }
  });

  it.each([
    null,
    { fileName: "ride.fit", handleId: null },
  ])("accepts source metadata %j", async (source) => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValueOnce(Response.json({
      initialized: true, panels: [{ ...collectionPanel, source }],
    }));
    const result = await api.getPanelSetups();
    expect(result.panels[0].source).toEqual(source ?? { fileName: null, handleId: null });
  });

  it("uses a stable operation key and create precondition with a bodyless revision response", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValueOnce(new Response(null, {
      status: 204, headers: { "Panel-Revision": revision },
    }));
    expect(await api.savePanelSetup(savedId, setup, { operationId, revision: null })).toEqual({ revision });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/panel-setups/${savedId}`);
    expect(options?.method).toBe("PUT");
    const headers = new Headers(options?.headers);
    expect(headers.get("Idempotency-Key")).toBe(operationId);
    expect(headers.get("If-None-Match")).toBe("*");
    expect(headers.get("If-Match")).toBeNull();
    expect(JSON.parse(String(options?.body))).toEqual({
      title: setup.title, x: 12, y: 24, width: 640, height: 320,
      horizontalDataField: "distance", verticalDataField: "enhanced_speed", source: setup.source,
    });
  });

  it("retries an uncertain update with the exact key, version and body", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    const nextRevision = "7e324a4a-0a17-4dcf-b74e-1e4ce27ae48c";
    fetchMock.mockRejectedValueOnce(new TypeError("Connection lost"));
    fetchMock.mockResolvedValueOnce(new Response(null, {
      status: 204, headers: { "Panel-Revision": nextRevision },
    }));
    const operation = { operationId, revision };
    await expect(api.savePanelSetup(savedId, setup, operation)).rejects.toThrow();
    expect(await api.savePanelSetup(savedId, setup, operation)).toEqual({ revision: nextRevision });
    expect(fetchMock.mock.calls).toHaveLength(2);
    const [firstUrl, first] = fetchMock.mock.calls[0];
    const [secondUrl, second] = fetchMock.mock.calls[1];
    expect(secondUrl).toBe(firstUrl);
    expect(second?.body).toBe(first?.body);
    expect(new Headers(second?.headers).get("Idempotency-Key")).toBe(operationId);
    expect(new Headers(second?.headers).get("If-Match")).toBe(`"${revision}"`);
    expect(new Headers(second?.headers).get("If-Match")).toBe(new Headers(first?.headers).get("If-Match"));
  });

  it.each([null, "not-a-uuid"])("rejects a successful response with invalid revision %s", async (header) => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValueOnce(new Response(null, {
      status: 204, headers: header === null ? {} : { "Panel-Revision": header },
    }));
    await expect(api.savePanelSetup(savedId, setup, { operationId, revision })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not send a mutation when browser-local journaling fails", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    await import(journalModulePath);
    const unavailable = vi.fn(() => {
      throw new DOMException("Storage unavailable", "QuotaExceededError");
    });
    vi.stubGlobal("localStorage", { getItem: unavailable, setItem: unavailable, removeItem: unavailable });
    vi.stubGlobal("indexedDB", { open: unavailable });
    await expect(api.savePanelSetup(savedId, setup, { operationId, revision })).rejects.toThrow();
    expect(unavailable).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces an unproven 503 rather than returning a successful revision", async () => {
    const api: CollectionPanelSetupApi = await import(apiModulePath);
    const journal: { listPendingMutations(): Promise<Array<{ operationId: string }>> } =
      await import(journalModulePath);
    fetchMock.mockResolvedValueOnce(Response.json({ title: "Unavailable", status: 503 }, { status: 503 }));
    await expect(api.savePanelSetup(savedId, setup, { operationId, revision })).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await journal.listPendingMutations()).toEqual(expect.arrayContaining([
      expect.objectContaining({ operationId }),
    ]));
  });
});
