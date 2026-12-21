import { useCallback, useEffect, useRef, useState } from "react";
import { AboutDialog } from "../components/AboutDialog.tsx";
import { AreaDataTitle } from "../components/AreaDataTitle.tsx";
import { ImportError } from "../components/ImportError.tsx";
import { PanelController } from "../components/DataPanel/PanelController.tsx";
import { PanelListDialog } from "../components/DataPanel/PanelListDialog.tsx";
import { createAddedPanelSetup, createDefaultPanelSetup, createLivePanel, isPanelSetupDirty } from "../domain/panelSetup.ts";
import { addPanel, bringFront, createWorkspace, restoreWorkspace, selectPanel, selectPanelFromList, sendBack, type Workspace } from "../domain/workspaceState.ts";
import { getPanelSetups, parsePanelMetadata, replayPendingSave } from "../services/panelSetupApi.ts";
import { listPendingMutations, removePendingMutation, type PendingMutation } from "../storage/pendingPanelMutations.ts";

interface LoadedWorkspace {
  workspace: Workspace;
  unresolved: Array<{ operation: PendingMutation; reason: string }>;
}

async function loadWorkspace(): Promise<LoadedWorkspace> {
  const pending = await listPendingMutations();
  const unresolved: LoadedWorkspace["unresolved"] = [];
  for (const operation of pending) {
    if (operation.method !== "PUT" || operation.request === null) {
      unresolved.push({ operation, reason: "This operation cannot yet be recovered." });
      continue;
    }
    try {
      const setup = parsePanelMetadata(operation.request);
      const result = await replayPendingSave(operation);
      const current = (await getPanelSetups()).panels.find((panel) => panel.id === operation.panelId);
      if (!current || current.revision !== result.revision || isPanelSetupDirty(current, setup)) {
        unresolved.push({ operation, reason: "The saved panel changed before it could be reconciled." });
        continue;
      }
      await removePendingMutation(operation.operationId);
    } catch (cause) {
      unresolved.push({
        operation,
        reason: cause instanceof Error ? cause.message : "The operation could not be recovered.",
      });
    }
  }
  const collection = await getPanelSetups();
  let workspace = collection.initialized
    ? restoreWorkspace(collection.panels)
    : pending.length === 0
      ? createWorkspace(createDefaultPanelSetup({ widthPx: 800, heightPx: 600 }))
      : { ...restoreWorkspace([]), initialization: "uninitialized" as const };
  for (const { operation } of unresolved) {
    if (operation.method !== "PUT" || operation.request === null) continue;
    const setup = parsePanelMetadata(operation.request);
    const existing = workspace.panels[operation.panelId];
    if (existing) {
      workspace = {
        ...workspace,
        panels: {
          ...workspace.panels,
          [operation.panelId]: { ...existing, current: setup },
        },
      };
    } else {
      const panel = createLivePanel(operation.panelId, `Panel ${workspace.nextLabel}`, setup, null, null);
      workspace = {
        ...workspace,
        panels: { ...workspace.panels, [panel.id]: panel },
        stacking: [...workspace.stacking, panel.id],
        nextLabel: workspace.nextLabel + 1,
      };
    }
  }
  return { workspace, unresolved };
}

export function ActivityScreen() {
  const dataAreaRef = useRef<HTMLDivElement>(null);
  const aboutFocus = useRef<HTMLElement | null>(null);
  const panelListFocus = useRef<HTMLElement | null>(null);
  const [loaded, setLoaded] = useState<LoadedWorkspace | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [loadErrorVisible, setLoadErrorVisible] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [gridVisible, setGridVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [panelListOpen, setPanelListOpen] = useState(false);
  const [panelTitles, setPanelTitles] = useState<Record<string, string>>({});
  const [dirtyPanels, setDirtyPanels] = useState<Record<string, boolean>>({});
  const [activePickers, setActivePickers] = useState<Record<string, boolean>>({});

  const onDirtyChange = useCallback((id: string, dirty: boolean) => {
    setDirtyPanels((current) => current[id] === dirty ? current : { ...current, [id]: dirty });
  }, []);
  const onPickerActiveChange = useCallback((id: string, active: boolean) => {
    setActivePickers((current) => current[id] === active ? current : { ...current, [id]: active });
  }, []);
  const onPanelTitleChange = useCallback((id: string, title: string) => {
    setPanelTitles((current) => current[id] === title ? current : { ...current, [id]: title });
  }, []);

  useEffect(() => {
    if (!aboutOpen && aboutFocus.current?.isConnected) {
      aboutFocus.current.focus();
      aboutFocus.current = null;
    }
  }, [aboutOpen]);
  useEffect(() => {
    if (!panelListOpen && panelListFocus.current?.isConnected) {
      panelListFocus.current.focus();
      panelListFocus.current = null;
    }
  }, [panelListOpen]);

  useEffect(() => {
    let cancelled = false;
    void loadWorkspace().then((result) => {
      if (!cancelled) setLoaded(result);
    }, (cause: unknown) => {
      if (!cancelled) {
        setLoadError(cause instanceof Error ? cause : new Error("Workspace load failed.", { cause }));
        setLoadErrorVisible(true);
      }
    });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  const dirty = loaded !== null && Object.values(loaded.workspace.panels).some((panel) =>
    dirtyPanels[panel.id] ?? isPanelSetupDirty(panel.current, panel.baseline));
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  function handleAddPanel() {
    const area = dataAreaRef.current;
    if (!area || !loaded) throw new Error("The workspace is not ready to add a panel.");
    const bounds = area.getBoundingClientRect();
    const setup = createAddedPanelSetup(
      { widthPx: window.innerWidth, heightPx: window.innerHeight },
      { leftPx: bounds.left, topPx: bounds.top, widthPx: bounds.width, heightPx: bounds.height },
    );
    const id = crypto.randomUUID();
    setLoaded((current) => {
      if (!current) throw new Error("The workspace is not ready to add a panel.");
      return { ...current, workspace: addPanel(current.workspace, setup, id) };
    });
  }

  function updateWorkspace(update: (workspace: Workspace) => Workspace) {
    setLoaded((current) => current ? { ...current, workspace: update(current.workspace) } : current);
  }

  return (
    <main className="activity-screen">
      <div className="activity-screen__content"
        inert={!loaded || aboutOpen || panelListOpen || Object.values(activePickers).some(Boolean)}
        aria-busy={!loaded && !loadError || Object.values(activePickers).some(Boolean)}>
        <AreaDataTitle
          gridVisible={gridVisible}
          onToggleGrid={() => setGridVisible((current) => !current)}
          onAddPanel={handleAddPanel}
          hasSelection={loaded?.workspace.selectedId != null}
          onOpenPanelList={() => {
            panelListFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setPanelListOpen(true);
          }}
          onBringFront={() => updateWorkspace((workspace) =>
            workspace.selectedId ? bringFront(workspace, workspace.selectedId) : workspace)}
          onSendBack={() => updateWorkspace((workspace) =>
            workspace.selectedId ? sendBack(workspace, workspace.selectedId) : workspace)}
          onOpenAbout={() => {
            aboutFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setAboutOpen(true);
          }}
        />
        <div className={`data-area${gridVisible ? " data-area--grid" : ""}`} ref={dataAreaRef}>
          {loaded?.workspace.stacking.map((id) => (
            <PanelController
              key={id}
              panel={loaded.workspace.panels[id]}
              dataAreaRef={dataAreaRef}
              onDirtyChange={onDirtyChange}
              onPickerActiveChange={onPickerActiveChange}
              onTitleChange={onPanelTitleChange}
              selected={loaded.workspace.selectedId === id}
              onSelect={() => updateWorkspace((workspace) => selectPanel(workspace, id))}
              mutationsBlocked={loaded.unresolved.some(({ operation }) => operation.panelId === id)}
            />
          ))}
        </div>
      </div>
      {!loaded && !loadError && <p className="activity-screen__setup-loading" role="status">Loading panel setup...</p>}
      {loadError && loadErrorVisible && (
        <ImportError error={loadError} title="Panel setup could not be loaded"
          message="The workspace or its pending operations could not be loaded. Reload to retry."
          onDismiss={() => setLoadErrorVisible(false)} />
      )}
      {loadError && !loadErrorVisible && (
        <div role="alert">
          The workspace could not be loaded.
          <button type="button" onClick={() => { setLoadError(null); setLoadAttempt((attempt) => attempt + 1); }}>
            Retry loading
          </button>
        </div>
      )}
      {loaded && loaded.unresolved.length > 0 && (
        <div role="alert">
          Some panel operations could not be confirmed. Reload to retry them before saving those panels.
          <ul>{loaded.unresolved.map(({ operation, reason }) => <li key={operation.operationId}>{reason}</li>)}</ul>
        </div>
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {panelListOpen && loaded && (
        <PanelListDialog
          panels={Object.values(loaded.workspace.panels).map((panel) => ({
            id: panel.id, label: panel.label, title: panelTitles[panel.id] ?? panel.current.title,
          }))}
          onClose={() => setPanelListOpen(false)}
          onSelect={(id) => {
            updateWorkspace((workspace) => selectPanelFromList(workspace, id));
            setPanelListOpen(false);
          }}
        />
      )}
    </main>
  );
}
