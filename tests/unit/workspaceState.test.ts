import { describe, expect, it } from "vitest";
import { createDefaultPanelSetup, type PanelSetup } from "../../src/domain/panelSetup.ts";

interface Panel {
  id: string;
  label: string;
  current: PanelSetup;
  persisted: boolean;
  baseline: PanelSetup | null;
}

interface Workspace {
  panels: Record<string, Panel>;
  selectedId: string | null;
  stacking: string[];
}

interface WorkspaceApi {
  createWorkspace(defaultSetup: PanelSetup): Workspace;
  addPanel(workspace: Workspace, setup: PanelSetup): Workspace;
  updatePanel(workspace: Workspace, id: string, setup: PanelSetup): Workspace;
  selectPanel(workspace: Workspace, id: string): Workspace;
  bringFront(workspace: Workspace, id: string): Workspace;
  sendBack(workspace: Workspace, id: string): Workspace;
  removePanel(workspace: Workspace, id: string): Workspace;
  hasUnsavedChanges(workspace: Workspace): boolean;
  restoreWorkspace(saved: readonly (PanelSetup & { id: string; revision: string })[]): Workspace;
}

const modulePath = "../../src/domain/workspaceState.ts";
const setup = createDefaultPanelSetup({ widthPx: 800, heightPx: 600 });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function workspaceApi(): Promise<WorkspaceApi> {
  return import(modulePath);
}

describe("workspace state (T004)", () => {
  it("starts with a clean, unsaved first-use panel", async () => {
    const api = await workspaceApi();
    const state = api.createWorkspace(setup);
    const id = Object.keys(state.panels)[0];
    expect(id).toMatch(uuid);
    expect(state.panels[id]).toMatchObject({
      id, current: setup, persisted: false, baseline: setup,
    });
    expect(api.hasUnsavedChanges(state)).toBe(false);
  });

  it("allocates distinct stable identities and labels without reusing deleted labels", async () => {
    const api = await workspaceApi();
    let state = api.createWorkspace(setup);
    state = api.addPanel(state, setup);
    const first = state.selectedId!;
    const firstLabel = state.panels[first].label;
    state = api.addPanel(state, setup);
    const second = state.selectedId!;
    expect(first).toMatch(uuid);
    expect(second).toMatch(uuid);
    expect(second).not.toBe(first);
    expect(state.panels[first].label).toBe(firstLabel);
    expect(state.panels[second].label).not.toBe(firstLabel);
    const labels = Object.values(state.panels).map((panel) => panel.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((label) => /\d+/.test(label))).toBe(true);
    state = api.removePanel(state, first);
    state = api.addPanel(state, setup);
    expect(state.panels[state.selectedId!].label).not.toBe(firstLabel);
    expect(state.panels[second].label).not.toBe(firstLabel);
    expect(Number(state.panels[state.selectedId!].label.match(/\d+/)?.[0]))
      .toBeGreaterThan(Number(state.panels[second].label.match(/\d+/)?.[0]));
  });

  it("selects without reordering and keeps stacking a permutation after front and back actions", async () => {
    const api = await workspaceApi();
    let state = api.createWorkspace(setup);
    state = api.addPanel(state, setup);
    state = api.addPanel(state, setup);
    const order = [...state.stacking];
    const target = order[0];
    state = api.selectPanel(state, target);
    expect(state.selectedId).toBe(target);
    expect(state.stacking).toEqual(order);
    state = api.bringFront(state, target);
    expect(state.stacking).toEqual([...order.slice(1), target]);
    state = api.sendBack(state, target);
    expect(state.stacking).toEqual(order);
    expect(new Set(state.stacking)).toEqual(new Set(Object.keys(state.panels)));
    expect(state.stacking).toHaveLength(Object.keys(state.panels).length);
  });

  it("aggregates independent dirty states and keeps a newly added panel dirty", async () => {
    const api = await workspaceApi();
    let state = api.createWorkspace(setup);
    const original = Object.keys(state.panels)[0];
    state = api.updatePanel(state, original, { ...setup, title: "Changed" });
    expect(api.hasUnsavedChanges(state)).toBe(true);
    state = api.updatePanel(state, original, setup);
    expect(api.hasUnsavedChanges(state)).toBe(false);
    state = api.addPanel(state, setup);
    expect(state.panels[state.selectedId!].baseline).toBeNull();
    expect(api.hasUnsavedChanges(state)).toBe(true);
  });

  it("restores saved panels in stable ID order without selection or dirty state", async () => {
    const api = await workspaceApi();
    const first = { ...setup, id: "00000000-0000-4000-8000-000000000001", revision: crypto.randomUUID() };
    const second = { ...setup, id: "00000000-0000-4000-8000-000000000002", revision: crypto.randomUUID() };
    const restored = api.restoreWorkspace([second, first]);
    expect(restored.stacking).toEqual([first.id, second.id]);
    expect(restored.selectedId).toBeNull();
    expect(api.hasUnsavedChanges(restored)).toBe(false);
    expect(() => api.restoreWorkspace([first, first])).toThrow();
  });
});
