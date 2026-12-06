import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelSetup } from "../../src/domain/panelSetup.ts";

interface SavedPanelSetup extends PanelSetup {
  readonly id: string;
  readonly ownerId: "default";
}

interface PanelSetupApi {
  getPanelSetup(): Promise<SavedPanelSetup | null>;
  savePanelSetup(setup: PanelSetup): Promise<SavedPanelSetup>;
}

const apiModulePath = "../../src/services/panelSetupApi.ts";
const domainModulePath = "../../src/domain/panelSetup.ts";
const handleId = "d30a23ec-98fd-4a0a-bd9a-78b327702a70";
const savedId = "eb31099b-1c01-4739-8414-371166d52a48";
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
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("panel setup API contract (T024)", () => {
  it("uses the same-origin endpoint and treats only 404 as an unsaved setup", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await api.getPanelSetup()).toBeNull();
    const [input, init] = fetchMock.mock.calls[0];
    expect(input).toBe("/api/v1/panel-setup");
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.body).toBeUndefined();
  });

  it("restores the committed identity and maps CSS-pixel fields to the domain model", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(wireSetup));
    expect(await api.getPanelSetup()).toEqual({
      ...setup, id: savedId, ownerId: "default",
    });
  });

  it("serializes only approved metadata even when the input has runtime and private fields", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(wireSetup));
    const current = {
      ...setup,
      id: "client-must-not-assign-id",
      ownerId: "client-must-not-assign-owner",
      activity: { speedMps: 5.4, elapsedSeconds: 10 },
      file: new File(["private-file-content"], "authorized-activity.fit"),
      path: "/private/activities/authorized-activity.fit",
      source: { ...setup.source, handle: { kind: "file" }, bytes: "private-file-content" },
    };
    expect(await api.savePanelSetup(current)).toEqual({ ...setup, id: savedId, ownerId: "default" });
    const [input, init] = fetchMock.mock.calls[0];
    expect(input).toBe("/api/v1/panel-setup");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("Content-Type")).toMatch(/^application\/json/);
    expect(typeof init?.body).toBe("string");
    expect(JSON.parse(String(init?.body))).toEqual({
      title: setup.title, x: 12, y: 24, width: 640, height: 320,
      horizontalDataField: "distance", verticalDataField: "enhanced_speed", source: setup.source,
    });
  });

  it("accepts nullable legacy axes and rejects unknown axis identifiers from the service", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json({
      ...wireSetup, horizontalDataField: null, verticalDataField: null,
    }));
    expect(await api.getPanelSetup()).toMatchObject({
      horizontalDataField: null, verticalDataField: null,
    });

    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, horizontalDataField: "position_lat" }));
    await expect(api.getPanelSetup()).rejects.toThrow(/metadata/i);
    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, verticalDataField: "gps_accuracy" }));
    await expect(api.getPanelSetup()).rejects.toThrow(/metadata/i);
    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, verticalDataField: "unrecognized_field" }));
    await expect(api.getPanelSetup()).rejects.toThrow(/metadata/i);
  });

  it("rejects invalid axes locally and includes valid nullable axes in the setup payload", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    await expect(api.savePanelSetup({
      ...setup, horizontalDataField: "position_lat" as never,
    })).rejects.toThrow(/metadata/i);
    await expect(api.savePanelSetup({
      ...setup, verticalDataField: "gps_accuracy" as never,
    })).rejects.toThrow(/metadata/i);
    await expect(api.savePanelSetup({
      ...setup, horizontalDataField: "unrecognized_field" as never,
    })).rejects.toThrow(/metadata/i);

    const legacy = { ...setup, horizontalDataField: null, verticalDataField: null };
    fetchMock.mockResolvedValue(Response.json({
      ...wireSetup, horizontalDataField: null, verticalDataField: null,
    }));
    await api.savePanelSetup(legacy);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      horizontalDataField: null, verticalDataField: null,
    });
  });

  it("sends null for no source and retains a session-only filename without a handle", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    const blank: PanelSetup = { ...setup, source: { fileName: null, handleId: null } };
    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, source: null }));
    expect((await api.savePanelSetup(blank)).source).toEqual(blank.source);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).source).toBeNull();
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, source: { fileName: "ride.fit", handleId: null } }));
    await api.savePanelSetup({ ...setup, source: { fileName: "ride.fit", handleId: null } });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).source).toEqual({
      fileName: "ride.fit", handleId: null,
    });
  });

  it.each([400, 503])("surfaces ProblemDetails for failed saves (%i) instead of returning success", async (status) => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(
      { title: "Setup could not be saved", status, detail: "Please retry the save." },
      { status, headers: { "Content-Type": "application/problem+json" } },
    ));
    await expect(api.savePanelSetup(setup)).rejects.toThrow(/Setup could not be saved|Please retry/);
  });

  it("does not turn unavailable stores, invalid successful responses or network failures into defaults", async () => {
    const api: PanelSetupApi = await import(apiModulePath);
    fetchMock.mockResolvedValue(Response.json(
      { title: "Setup store unavailable", status: 503 },
      { status: 503, headers: { "Content-Type": "application/problem+json" } },
    ));
    await expect(api.getPanelSetup()).rejects.toThrow(/unavailable/i);
    fetchMock.mockResolvedValue(Response.json({ ...wireSetup, width: 199 }));
    await expect(api.getPanelSetup()).rejects.toThrow();
    fetchMock.mockRejectedValue(new TypeError("Network unavailable"));
    await expect(api.savePanelSetup(setup)).rejects.toThrow(/network|unavailable/i);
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
