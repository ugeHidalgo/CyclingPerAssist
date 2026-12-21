import { describe, expect, it } from "vitest";
import { createDefaultPanelSetup } from "../../src/domain/panelSetup.ts";
import { addPanel, bringFront, createWorkspace, removePanel, selectPanel, selectPanelFromList, sendBack } from "../../src/domain/workspaceState.ts";

describe("workspace selection and layering (T027)", () => {
  it("selects directly without reordering and moves only the target for list and layer actions", () => {
    const setup = createDefaultPanelSetup({ widthPx: 800, heightPx: 600 });
    let workspace = createWorkspace(setup);
    workspace = addPanel(workspace, setup);
    workspace = addPanel(workspace, setup);
    const [first, second, third] = workspace.stacking;
    const geometry = Object.fromEntries(Object.entries(workspace.panels).map(([id, panel]) => [id, panel.current]));

    workspace = selectPanel(workspace, first);
    expect(workspace.selectedId).toBe(first);
    expect(workspace.stacking).toEqual([first, second, third]);
    workspace = selectPanelFromList(workspace, second);
    expect(workspace.selectedId).toBe(second);
    expect(workspace.stacking).toEqual([first, third, second]);
    workspace = sendBack(workspace, second);
    expect(workspace.stacking).toEqual([second, first, third]);
    workspace = bringFront(workspace, first);
    expect(workspace.stacking).toEqual([second, third, first]);
    expect(Object.fromEntries(Object.entries(workspace.panels).map(([id, panel]) => [id, panel.current]))).toEqual(geometry);
    workspace = removePanel(workspace, second);
    workspace = addPanel(workspace, setup);
    expect(workspace.panels[first].label).toBe("Panel 1");
    expect(workspace.panels[third].label).toBe("Panel 3");
    expect(workspace.panels[workspace.selectedId!].label).toBe("Panel 4");
  });
});
