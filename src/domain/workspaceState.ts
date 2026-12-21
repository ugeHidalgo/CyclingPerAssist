import { createLivePanel, isPanelSetupDirty, type LivePanel, type PanelSetup } from "./panelSetup.ts";

export interface Workspace {
  panels: Record<string, LivePanel>;
  selectedId: string | null;
  stacking: string[];
  nextLabel: number;
  initialization: "loading" | "uninitialized" | "initialized" | "load-error";
  dialog: { type: string; panelId?: string } | null;
}

export function createWorkspace(defaultSetup: PanelSetup): Workspace {
  const id = crypto.randomUUID();
  return {
    panels: {
      [id]: createLivePanel(id, "Panel 1", defaultSetup, defaultSetup, null),
    },
    selectedId: null,
    stacking: [id],
    nextLabel: 2,
    initialization: "uninitialized",
    dialog: null,
  };
}

export function restoreWorkspace(saved: readonly (PanelSetup & { id: string; revision: string })[]): Workspace {
  const panels: Record<string, LivePanel> = {};
  const ordered = [...saved].sort((left, right) => left.id.localeCompare(right.id));
  for (const [index, setup] of ordered.entries()) {
    if (panels[setup.id]) throw new Error("Cannot restore duplicate panel IDs.");
    panels[setup.id] = createLivePanel(setup.id, `Panel ${index + 1}`, setup, setup, setup.revision);
  }
  return {
    panels, selectedId: null, stacking: ordered.map((panel) => panel.id),
    nextLabel: ordered.length + 1, initialization: "initialized", dialog: null,
  };
}

export function addPanel(workspace: Workspace, setup: PanelSetup, id = crypto.randomUUID()): Workspace {
  if (workspace.panels[id]) throw new Error("Cannot add a panel with an existing ID.");
  return {
    ...workspace,
    panels: {
      ...workspace.panels,
      [id]: createLivePanel(id, `Panel ${workspace.nextLabel}`, setup, null, null),
    },
    selectedId: id,
    stacking: [...workspace.stacking, id],
    nextLabel: workspace.nextLabel + 1,
  };
}

export function updatePanel(workspace: Workspace, id: string, setup: PanelSetup): Workspace {
  const panel = workspace.panels[id];
  if (!panel) throw new Error("Cannot update a panel that is not in the workspace.");
  return { ...workspace, panels: { ...workspace.panels, [id]: { ...panel, current: setup } } };
}

export function selectPanel(workspace: Workspace, id: string): Workspace {
  if (!workspace.panels[id]) throw new Error("Cannot select a panel that is not in the workspace.");
  return { ...workspace, selectedId: id };
}

export function bringFront(workspace: Workspace, id: string): Workspace {
  if (!workspace.panels[id]) throw new Error("Cannot reorder a panel that is not in the workspace.");
  return { ...workspace, stacking: [...workspace.stacking.filter((item) => item !== id), id] };
}

export function selectPanelFromList(workspace: Workspace, id: string): Workspace {
  return bringFront(selectPanel(workspace, id), id);
}

export function sendBack(workspace: Workspace, id: string): Workspace {
  if (!workspace.panels[id]) throw new Error("Cannot reorder a panel that is not in the workspace.");
  return { ...workspace, stacking: [id, ...workspace.stacking.filter((item) => item !== id)] };
}

export function removePanel(workspace: Workspace, id: string): Workspace {
  if (!workspace.panels[id]) throw new Error("Cannot remove a panel that is not in the workspace.");
  const panels = { ...workspace.panels };
  delete panels[id];
  return {
    ...workspace, panels,
    selectedId: workspace.selectedId === id ? null : workspace.selectedId,
    stacking: workspace.stacking.filter((item) => item !== id),
  };
}

export function hasUnsavedChanges(workspace: Workspace): boolean {
  return Object.values(workspace.panels).some((panel) => isPanelSetupDirty(panel.current, panel.baseline));
}
