import { useEffect, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseFitActivity } from "../../adapters/fitActivity.ts";
import { DataPanel } from "./DataPanel.tsx";
import { DeletePanelDialog } from "./DeletePanelDialog.tsx";
import { ConflictResolutionDialog } from "./ConflictResolutionDialog.tsx";
import { ImportError } from "../ImportError.tsx";
import { GenericDataChart } from "../GenericDataChart.tsx";
import { SaveConfirmation } from "../SaveConfirmation.tsx";
import { deletePanelSetup, getPanelSetups, parsePanelMetadata, replayPendingDelete, replayPendingSave, savePanelSetup, PanelSetupApiError, type VersionedPanelSetup } from "../../services/panelSetupApi.ts";
import {
  canCheckActivityReadPermission,
  canRequestActivityReadPermission,
  createActivityHandleId,
  getActivityFileHandle,
  storeActivityFileHandle,
  supportsPersistentActivityFileHandles,
  type RequestableActivityFileHandle,
} from "../../storage/activityFileHandles.ts";
import { removePendingMutation } from "../../storage/pendingPanelMutations.ts";
import type { PendingMutation } from "../../storage/pendingPanelMutations.ts";
import type { ActivityWarning, AxisSelection, AxisWarning, ChartPoint, SelectedActivity } from "../../domain/activity.ts";
import { HORIZONTAL_AXIS_FIELDS, VERTICAL_AXIS_FIELDS } from "../../domain/axisFields.ts";
import { ActivityImportError } from "../../domain/importError.ts";
import {
  initialImportState,
  transitionImportState,
} from "../../domain/importState.ts";
import {
  clampPanelPosition,
  createDefaultPanelSetup,
  normalizePanelTitle,
  isPanelSetupDirty,
  type PanelSetup,
  type PanelSourceState,
  type LivePanel,
} from "../../domain/panelSetup.ts";
import { buildChartPoints, getUnavailableAxisFields } from "../../domain/timeline.ts";
import type { RefObject } from "react";

function toImportError(error: unknown): ActivityImportError {
  if (error instanceof ActivityImportError) {
    return error;
  }

  return new ActivityImportError("invalid", { cause: error });
}

function describeWarning(warning: ActivityWarning): string {
  const recordLabel = warning.count === 1 ? "record" : "records";

  if (warning.type === "omitted-timestamp-less-records") {
    return `Omitted ${warning.count} ${recordLabel} without timestamps from the elapsed-time timeline.`;
  }

  return `Speed is missing from ${warning.count} ${recordLabel}.`;
}

interface PendingActivityHandle {
  id: string | null;
  handle: FileSystemFileHandle;
}

interface AppliedChartProjection {
  readonly activity: SelectedActivity;
  readonly selection: AxisSelection;
  readonly points: readonly ChartPoint[];
}

function sameAxisSelection(left: AxisSelection, right: AxisSelection): boolean {
  return left.horizontalDataField === right.horizontalDataField &&
    left.verticalDataField === right.verticalDataField;
}

function axisFieldName(fieldId: string): string {
  return [...HORIZONTAL_AXIS_FIELDS, ...VERTICAL_AXIS_FIELDS]
    .find((field) => field.id === fieldId)?.label ?? fieldId;
}

interface PanelControllerProps {
  panel: LivePanel;
  dataAreaRef: RefObject<HTMLDivElement | null>;
  onDirtyChange: (id: string, dirty: boolean) => void;
  onPickerActiveChange: (id: string, active: boolean) => void;
  onTitleChange: (id: string, title: string) => void;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onFocusWorkspace: () => void;
  onRecreate: (setup: PanelSetup) => void;
  onAcceptRemote: (remote: VersionedPanelSetup) => void;
  onDeleteDialogChange: (open: boolean) => void;
  pendingDeletion: {
    operation: PendingMutation; deleteResult?: 204 | 404 | 412; remote?: VersionedPanelSetup | null;
  } | null;
  pendingSaveRecovery: {
    operation: PendingMutation; conflict?: boolean; remote?: VersionedPanelSetup | null;
  } | null;
  onOperationResolved: (operationId: string) => void;
  mutationsBlocked: boolean;
}

export function PanelController({
  panel, dataAreaRef, onDirtyChange, onPickerActiveChange, onTitleChange, selected, onSelect,
  onRemove, onFocusWorkspace, onRecreate, onAcceptRemote, onDeleteDialogChange, pendingDeletion, pendingSaveRecovery, onOperationResolved, mutationsBlocked,
}: PanelControllerProps) {
  const [state, dispatch] = useReducer(
    transitionImportState,
    initialImportState,
  );
  const requestId = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedPanel = useRef(panel.persisted || panel.baseline === null);
  const [filePickerState, setFilePickerState] = useState<
    "closed" | "opening" | "open"
  >("closed");
  const [panelSetup, setPanelSetup] = useState<PanelSetup>(panel.current);
  const [panelSource, setPanelSource] = useState<PanelSourceState>({
    status: "none",
  });
  const [dismissedErrorRequestId, setDismissedErrorRequestId] = useState<
    number | null
  >(null);
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [setupLoading, setSetupLoading] = useState(Boolean(panel.current.source.fileName));
  const [setupLoaded] = useState(true);
  const [reloadHandle, setReloadHandle] = useState<RequestableActivityFileHandle | null>(null);
  const [restoringActivity, setRestoringActivity] = useState(false);
  const [lastConfirmed, setLastConfirmed] = useState<PanelSetup | null>(panel.baseline);
  const [revision, setRevision] = useState(panel.revision);
  const [savePrompt, setSavePrompt] = useState<PanelSetup | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ operationId: string; remote: VersionedPanelSetup | null } | null>(
    pendingDeletion?.deleteResult !== undefined
      ? { operationId: pendingDeletion.operation.operationId, remote: pendingDeletion.remote ?? null }
      : pendingSaveRecovery?.conflict
        ? { operationId: pendingSaveRecovery.operation.operationId, remote: pendingSaveRecovery.remote ?? null }
      : null,
  );
  const [conflictOpen, setConflictOpen] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [operationError, setOperationError] = useState<{
    error: Error; title: string; message: string;
  } | null>(null);
  const [axisWarnings, setAxisWarnings] = useState<AxisWarning[]>([]);
  const [axisRefreshing, setAxisRefreshing] = useState(false);
  const [axisRefreshError, setAxisRefreshError] = useState<Error | null>(null);
  const [chartProjection, setChartProjection] = useState<AppliedChartProjection | null>(null);
  const setupRef = useRef(panelSetup);
  setupRef.current = panelSetup;
  const pendingHandle = useRef<PendingActivityHandle | null>(null);
  const successfulSource = useRef<PanelSourceState>({ status: "none" });
  const returnFocus = useRef<HTMLElement | null>(null);
  const retryAxisSelection = useRef<AxisSelection | null>(null);
  const pendingSave = useRef<{ operationId: string; revision: string | null; snapshot: PanelSetup; entry?: PendingMutation; resultRevision?: string } | null>(
    pendingSaveRecovery ? {
      operationId: pendingSaveRecovery.operation.operationId,
      revision: pendingSaveRecovery.operation.precondition === "*" ? null : pendingSaveRecovery.operation.precondition.slice(1, -1),
      snapshot: panel.current,
      entry: pendingSaveRecovery.operation,
    } : null,
  );
  const pendingDelete = useRef<{
    operationId: string; revision: string; result: 204 | 404 | 412 | null; snapshot: PanelSetup; saveSnapshot: boolean; baseline?: PanelSetup; entry?: PendingMutation;
  } | null>(pendingDeletion ? {
    operationId: pendingDeletion.operation.operationId,
    revision: pendingDeletion.operation.precondition.slice(1, -1),
    result: pendingDeletion.deleteResult ?? null,
    snapshot: panel.current,
    saveSnapshot: pendingDeletion.operation.localSnapshot !== undefined,
    baseline: pendingDeletion.operation.localBaseline ? parsePanelMetadata(pendingDeletion.operation.localBaseline) : undefined,
    entry: pendingDeletion.operation,
  } : null);

  function reportOperationError(title: string, cause: unknown, fallback: string) {
    setOperationError({
      error: cause instanceof Error ? cause : new Error(fallback, { cause }),
      title,
      message: cause instanceof PanelSetupApiError ? cause.message : fallback,
    });
  }

  useEffect(() => {
    if (!operationError && !savePrompt && !saving && !restoringActivity && returnFocus.current?.isConnected) {
      returnFocus.current.focus();
      returnFocus.current = null;
    }
  }, [operationError, savePrompt, saving, restoringActivity]);

  useEffect(() => {
    const handleWindowBlur = () => {
      setFilePickerState((current) =>
        current === "opening" ? "open" : current,
      );
    };
    const handleWindowFocus = () => {
      setFilePickerState((current) =>
        current === "closed" ? current : "closed",
      );
    };

    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    return () => {
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, []);

  useEffect(() => {
    const dataArea = dataAreaRef.current;
    if (!dataArea) {
      return;
    }

    const updateDefaultSetup = () => {
      const bounds = dataArea.getBoundingClientRect();
      if (bounds.width > 0 && bounds.height > 0) {
        const area = { widthPx: bounds.width, heightPx: bounds.height };
        if (!initializedPanel.current) {
          initializedPanel.current = true;
          const geometry = createDefaultPanelSetup(area);
          setPanelSetup((current) => ({
            ...current,
            ...geometry,
            title: current.title,
            source: current.source,
          }));
          if (!panel.persisted) {
            setLastConfirmed((current) => current && ({
              ...current, xPx: geometry.xPx, yPx: geometry.yPx,
              widthPx: geometry.widthPx, heightPx: geometry.heightPx,
            }));
          }
        } else {
          setPanelSetup((current) => clampPanelPosition(current, area));
        }
      }
    };

    updateDefaultSetup();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateDefaultSetup);
      observer.observe(dataArea);
      return () => observer.disconnect();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const saved = panel.current;
        if (!saved.source.fileName) return;
        const unavailable = {
          status: "unavailable" as const, fileName: saved.source.fileName, handleId: saved.source.handleId,
        };
        setPanelSource(unavailable);
        successfulSource.current = unavailable;
        if (!saved.source.handleId || !supportsPersistentActivityFileHandles()) return;
        try {
          const handle = await getActivityFileHandle(saved.source.handleId);
          if (cancelled || !handle || !canCheckActivityReadPermission(handle)) return;
          if (canRequestActivityReadPermission(handle)) setReloadHandle(handle);
          if (await handle.queryPermission({ mode: "read" }) !== "granted" || cancelled) return;
          await restoreSavedActivity(handle, unavailable, () => cancelled);
        } catch (cause) {
          if (cancelled) return;
          if (!(cause instanceof DOMException &&
              (cause.name === "NotFoundError" || cause.name === "NotAllowedError"))) {
            reportOperationError("Saved activity unavailable", cause,
              "The saved activity or browser-local reference could not be read. Select the file again.");
          }
        }
      } catch (cause) {
        if (!cancelled) {
          reportOperationError("Saved activity unavailable", cause, "The saved activity could not be loaded. Please select it again.");
        }
      } finally {
        if (!cancelled) setSetupLoading(false);
      }
    }
    void restore();
    return () => { cancelled = true; requestId.current++; };
  }, []);

  async function restoreSavedActivity(
    handle: FileSystemFileHandle,
    source: Extract<PanelSourceState, { status: "unavailable" }>,
    cancelled: () => boolean,
  ) {
    const file = await handle.getFile();
    const activity = await parseFitActivity(source.fileName, await file.arrayBuffer());
    if (cancelled()) return;
    const id = ++requestId.current;
    dispatch({ type: "start", requestId: id });
    dispatch({ type: "success", requestId: id, activity });
    const available = { ...source, status: "available" as const };
    successfulSource.current = available;
    setPanelSource(available);
    setReloadHandle(null);
  }

  async function handleReloadActivity() {
    if (restoringActivity) return;
    const handle = reloadHandle;
    const source = panelSource;
    if (!handle || source.status !== "unavailable") {
      reportOperationError("Activity cannot be restored", new Error("No local source reference"),
        "The browser-local file reference is unavailable. Select the activity file again.");
      return;
    }
    returnFocus.current = fileInputRef.current?.closest(".data-panel")
      ?.querySelector<HTMLButtonElement>('button[aria-label="Options"]') ?? null;
    setRestoringActivity(true);
    try {
      if (await handle.requestPermission({ mode: "read" }) !== "granted") {
        throw new Error("Read access was not granted.");
      }
      await restoreSavedActivity(handle, source, () => false);
    } catch (cause) {
      reportOperationError("Activity could not be restored", cause,
        "Read access was not granted or the saved file could not be read. Allow access and retry, or select the file again.");
    } finally {
      setRestoringActivity(false);
    }
  }

  const currentSetup = titleEditing ? { ...panelSetup, title: normalizePanelTitle(titleDraft) } : panelSetup;
  const dirty = isPanelSetupDirty(currentSetup, lastConfirmed);
  useEffect(() => {
    onDirtyChange(panel.id, dirty);
  }, [dirty, onDirtyChange, panel.id]);
  useEffect(() => {
    onTitleChange(panel.id, currentSetup.title);
  }, [currentSetup.title, onTitleChange, panel.id]);
  useEffect(() => {
    onPickerActiveChange(panel.id, filePickerState !== "closed");
    return () => onPickerActiveChange(panel.id, false);
  }, [filePickerState, onPickerActiveChange, panel.id]);

  function handleFileSelected(file: File | FileSystemFileHandle, handle?: FileSystemFileHandle) {
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;
    const previousSource = successfulSource.current;
    const previousPending = pendingHandle.current;
    pendingHandle.current = null;
    setAxisRefreshError(null);
    setPanelSource({
      status: "available",
      handleId: null,
      fileName: file.name,
    });
    setPanelSetup((current) => ({
      ...current,
      source: { handleId: null, fileName: file.name },
    }));
    dispatch({ type: "start", requestId: currentRequestId });

    void importFile(file, currentRequestId, previousSource, handle, previousPending);
  }

  function handleOpenFilePicker() {
    const fileInput = fileInputRef.current;
    if (!fileInput) {
      throw new Error("The activity file picker is not available.");
    }

    setFilePickerState("opening");
    if (supportsPersistentActivityFileHandles() && window.showOpenFilePicker) {
      void pickPersistentFile();
    } else {
      fileInput.click();
    }
  }

  async function pickPersistentFile() {
    try {
      const picker = window.showOpenFilePicker;
      if (!picker) throw new Error("The persistent activity file picker is unavailable.");
      const [handle] = await picker.call(window);
      setFilePickerState("closed");
      if (!handle) throw new Error("No activity file handle was returned by the picker.");
      handleFileSelected(handle, handle);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        reportOperationError("Activity file could not be opened", cause, "The activity file could not be opened. Please select it again.");
      }
    } finally {
      setFilePickerState("closed");
    }
  }

  function handleFilePickerClosed() {
    setFilePickerState("closed");
  }

  async function importFile(
    file: File | FileSystemFileHandle,
    currentRequestId: number,
    previousSource: PanelSourceState,
    handle?: FileSystemFileHandle,
    previousPending: PendingActivityHandle | null = null,
  ) {
    let data: ArrayBuffer;
    try {
      const selected = "getFile" in file ? await file.getFile() : file;
      data = await selected.arrayBuffer();
      if (requestId.current !== currentRequestId) return;
    } catch (error) {
      if (requestId.current !== currentRequestId) return;
      pendingHandle.current = previousPending;
      setPanelSource(previousSource);
      setPanelSetup((current) => ({
        ...current,
        source:
          previousSource.status === "none"
            ? { handleId: null, fileName: null }
            : {
                handleId: previousSource.handleId,
                fileName: previousSource.fileName,
              },
      }));
      dispatch({
        type: "failure",
        requestId: currentRequestId,
        error: new ActivityImportError("read", { cause: error }),
      });
      return;
    }

    try {
      const activity = await parseFitActivity(file.name, data);
      if (requestId.current !== currentRequestId) return;
      dispatch({ type: "success", requestId: currentRequestId, activity });
      setReloadHandle(null);
      successfulSource.current = { status: "available", fileName: file.name, handleId: null };
      if (handle) {
        pendingHandle.current = { id: null, handle };
        try {
          const id = createActivityHandleId();
          pendingHandle.current = { id, handle };
          const source = { status: "available" as const, fileName: file.name, handleId: id };
          successfulSource.current = source;
          setPanelSource(source);
          setPanelSetup((current) => ({ ...current, source: { fileName: file.name, handleId: id } }));
          await storeActivityFileHandle(id, handle);
          if (pendingHandle.current?.id === id) pendingHandle.current = null;
        } catch (cause) {
          if (requestId.current === currentRequestId) {
            reportOperationError("Activity reference could not be stored", cause,
              "The activity remains available but its browser-local reference could not be stored. Choose Save to retry.");
          }
        }
      }
    } catch (error) {
      if (requestId.current !== currentRequestId) return;
      pendingHandle.current = previousPending;
      setPanelSource(previousSource);
      setPanelSetup((current) => ({
        ...current,
        source:
          previousSource.status === "none"
            ? { handleId: null, fileName: null }
            : {
                handleId: previousSource.handleId,
                fileName: previousSource.fileName,
              },
      }));
      dispatch({
        type: "failure",
        requestId: currentRequestId,
        error: toImportError(error),
      });
    }
  }

  const activity = state.status === "empty" ? null : state.activity;
  const axisSelection: AxisSelection = {
    horizontalDataField: panelSetup.horizontalDataField,
    verticalDataField: panelSetup.verticalDataField,
  };
  const currentProjection = chartProjection &&
    chartProjection.activity === activity &&
    sameAxisSelection(chartProjection.selection, axisSelection)
    ? chartProjection
    : null;

  useEffect(() => {
    if (!activity || axisSelection.horizontalDataField === null || axisSelection.verticalDataField === null) {
      setChartProjection(null);
      setAxisWarnings([]);
      return;
    }

    if (chartProjection?.activity === activity &&
      sameAxisSelection(chartProjection.selection, axisSelection)) return;

    retryAxisSelection.current = axisSelection;
    try {
      const records = activity.records ?? [];
      const points = buildChartPoints(records, axisSelection);
      const unavailableFields = getUnavailableAxisFields(records, axisSelection);
      setChartProjection({ activity, selection: axisSelection, points });
      setAxisWarnings(unavailableFields.map((field): AxisWarning => ({ field, context: "source" })));
      setAxisRefreshError(null);
    } catch (cause) {
      setAxisRefreshError(
        cause instanceof Error ? cause : new Error("The chart could not be refreshed.", { cause }),
      );
    }
  }, [
    activity,
    axisSelection.horizontalDataField,
    axisSelection.verticalDataField,
    chartProjection,
  ]);
  const errorDialogVisible =
    state.status === "error" &&
    state.requestId !== dismissedErrorRequestId;
  const selectedFileName =
    panelSource.status === "none" ? null : panelSource.fileName;
  const axisRefreshErrorMessage = axisRefreshError
    ? `Chart refresh failed: ${axisRefreshError.message}. The previously applied axes and chart are unchanged.`
    : null;

  function describeAxisWarning(warning: AxisWarning): string {
    const label = axisFieldName(warning.field);
    return `No usable data for ${label} in the selected activity. Choose another field to display a chart.`;
  }

  async function handleAxisSelectionSave(selection: AxisSelection): Promise<boolean> {
    if (axisRefreshing) return false;
    if (selection.horizontalDataField === null || selection.verticalDataField === null) {
      setAxisRefreshError(new Error("Choose both horizontal and vertical fields before applying the chart."));
      return false;
    }
    if (!activity) {
      setAxisRefreshError(new Error("Select and load an activity before choosing chart axes."));
      return false;
    }

    const generatedTitle = normalizePanelTitle(
      `${axisFieldName(selection.verticalDataField)} / ${axisFieldName(selection.horizontalDataField)}`,
    );
    retryAxisSelection.current = selection;
    setAxisRefreshError(null);
    setAxisRefreshing(true);
    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const records = activity.records ?? [];
      const points = buildChartPoints(records, selection);
      const unavailableFields = getUnavailableAxisFields(records, selection);
      setChartProjection({ activity, selection, points });
      setPanelSetup((current) => ({
        ...current,
        title: generatedTitle,
        horizontalDataField: selection.horizontalDataField,
        verticalDataField: selection.verticalDataField,
      }));
      if (titleEditing) setTitleDraft(generatedTitle);
      setAxisWarnings(unavailableFields.map((field): AxisWarning => ({ field, context: "source" })));
      return true;
    } catch (cause) {
      setAxisRefreshError(
        cause instanceof Error ? cause : new Error("The chart could not be refreshed.", { cause }),
      );
      return false;
    } finally {
      setAxisRefreshing(false);
    }
  }

  function handleRetryAxisRefresh() {
    const selection = retryAxisSelection.current;
    if (selection) void handleAxisSelectionSave(selection);
  }

  function handleEditTitle() {
    setTitleDraft(panelSetup.title);
    setTitleEditing(true);
  }
  function handleTitleFinishEditing() {
    const normalizedTitle = normalizePanelTitle(titleDraft);
    setPanelSetup((current) => ({
      ...current,
      title: normalizedTitle,
    }));
    setTitleDraft(normalizedTitle);
    setTitleEditing(false);
  }

  function handleSave() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (saving) {
      reportOperationError("Pending operation requires recovery", new Error("Save in progress"),
        "Wait for the current save to finish before starting another operation.");
      return;
    }
    if (mutationsBlocked) {
      reportOperationError("Pending operations require recovery", new Error("Multiple unresolved panel operations"),
        "Reload to recover pending operations before changing this panel.");
      return;
    }
    if (conflict) {
      setConflictOpen(true);
      onDeleteDialogChange(true);
      return;
    }
    if (pendingDelete.current !== null) {
      reportOperationError("Pending operation requires recovery", new Error("Unresolved panel operation"),
        "Reload to retry the existing operation before saving this panel.");
      return;
    }
    if (!setupLoaded || state.status === "loading") {
      reportOperationError("Panel setup cannot be saved yet", new Error("Setup not ready"),
        "Wait for setup and activity loading to finish. If setup loading failed, reload the application to retry.");
      return;
    }
    const snapshot = pendingSave.current?.snapshot ??
      { ...setupRef.current, title: titleEditing ? normalizePanelTitle(titleDraft) : setupRef.current.title };
    if (!pendingSave.current) {
      setPanelSetup(snapshot);
      setTitleEditing(false);
    }
    setSavePrompt(snapshot);
  }

  function closeDeleteDialog() {
    setDeleteOpen(false);
    onDeleteDialogChange(false);
    const target = returnFocus.current;
    returnFocus.current = null;
    window.setTimeout(() => {
      if (target?.isConnected) target.focus();
      else onFocusWorkspace();
    }, 0);
  }

  function handleDelete() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (mutationsBlocked) {
      reportOperationError("Pending operations require recovery", new Error("Multiple unresolved panel operations"),
        "Reload to recover pending operations before changing this panel.");
      return;
    }
    if (conflict) {
      setConflictOpen(true);
      onDeleteDialogChange(true);
      return;
    }
    if (saving || savePrompt || pendingSave.current) {
      reportOperationError("Pending operation requires recovery", new Error("Unresolved panel operation"),
        "Resolve the pending operation before deleting this panel.");
      return;
    }
    setDeleteError(null);
    setDeleteOpen(true);
    onDeleteDialogChange(true);
  }

  async function confirmDelete() {
    if (deleting) return;
    if (revision === null && pendingDelete.current === null) {
      closeDeleteDialog();
      onRemove();
      return;
    }
    const operation = pendingDelete.current ?? {
      operationId: crypto.randomUUID(), revision: revision!, result: null, snapshot: currentSetup, saveSnapshot: true,
      baseline: lastConfirmed ?? undefined,
    };
    pendingDelete.current = operation;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = operation.result ?? await (operation.entry
        ? replayPendingDelete(operation.entry)
        : deletePanelSetup(panel.id, operation.operationId, operation.revision,
          operation.saveSnapshot ? operation.snapshot : undefined, operation.baseline));
      operation.result = result;
      const collection = await getPanelSetups();
      const remote = collection.panels.find((item) => item.id === panel.id);
      if (result !== 204 || remote) {
        setDeleteOpen(false);
        setConflict({ operationId: operation.operationId, remote: remote ?? null });
        setConflictOpen(true);
        return;
      }
      await removePendingMutation(operation.operationId);
      onOperationResolved(operation.operationId);
      pendingDelete.current = null;
      closeDeleteDialog();
      onRemove();
    } catch (cause) {
      if (cause instanceof PanelSetupApiError && (cause.status === 400 || cause.status === 409)) {
        try {
          await removePendingMutation(operation.operationId);
          onOperationResolved(operation.operationId);
          pendingDelete.current = null;
          setDeleteError("The deletion was rejected. Close this dialog and confirm again to retry.");
        } catch (journalError) {
          setDeleteError(journalError instanceof Error ? journalError.message : "The pending operation could not be cleared.");
        }
      } else {
        setDeleteError(cause instanceof Error
          ? `Deletion could not be confirmed. Retry the same operation. ${cause.message}`
          : "Deletion could not be confirmed. Retry the same operation.");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function resolveConflict(keep: boolean) {
    if (!conflict || resolvingConflict) return;
    setResolvingConflict(true);
    setConflictError(null);
    try {
      await removePendingMutation(conflict.operationId);
      onOperationResolved(conflict.operationId);
      pendingDelete.current = null;
      pendingSave.current = null;
      setConflict(null);
      setConflictOpen(false);
      onDeleteDialogChange(false);
      if (keep && conflict.remote) {
        setLastConfirmed(conflict.remote);
        setRevision(conflict.remote.revision);
      } else if (keep) {
        setLastConfirmed(null);
        setRevision(null);
        onRecreate(currentSetup);
      } else if (conflict.remote) {
        onAcceptRemote(conflict.remote);
      } else {
        onRemove();
      }
      const target = returnFocus.current;
      window.setTimeout(() => {
        if (target?.isConnected) target.focus();
        else onFocusWorkspace();
      }, 0);
    } catch (cause) {
      setConflictError(cause instanceof Error ? cause.message : "The conflict could not be resolved.");
    } finally {
      setResolvingConflict(false);
    }
  }

  async function confirmSave() {
    if (!savePrompt || saving) return;
    setSaving(true);
    setSavePrompt(null);
    returnFocus.current = null;
    const options = fileInputRef.current?.closest(".data-panel")
      ?.querySelector<HTMLButtonElement>('button[aria-label="Options"]');
    window.setTimeout(() => { if (options?.isConnected) options.focus(); }, 0);
    try {
      const local = pendingSave.current ? null : pendingHandle.current;
      let snapshot = savePrompt;
      if (local) {
        const id = local.id ?? createActivityHandleId();
        pendingHandle.current = { id, handle: local.handle };
        snapshot = { ...snapshot, source: { ...snapshot.source, handleId: id } };
        setPanelSetup(snapshot);
        if (snapshot.source.fileName) {
          successfulSource.current = {
            status: "available", fileName: snapshot.source.fileName, handleId: id,
          };
          setPanelSource(successfulSource.current);
        }
        await storeActivityFileHandle(id, local.handle);
        pendingHandle.current = null;
      }
      const operation = pendingSave.current ?? { operationId: crypto.randomUUID(), revision, snapshot };
      pendingSave.current = operation;
      const result = operation.resultRevision ? { revision: operation.resultRevision } : await (operation.entry
        ? replayPendingSave(operation.entry)
        : savePanelSetup(panel.id, operation.snapshot, operation));
      operation.resultRevision = result.revision;
      const collection = await getPanelSetups();
      const committed = collection.panels.find((item) => item.id === panel.id);
      if (!committed || committed.revision !== result.revision ||
          isPanelSetupDirty(committed, operation.snapshot)) {
        setSavePrompt(null);
        setConflict({ operationId: operation.operationId, remote: committed ?? null });
        setConflictOpen(true);
        onDeleteDialogChange(true);
        return;
      }
      await removePendingMutation(operation.operationId);
      onOperationResolved(operation.operationId);
      setLastConfirmed(committed);
      setRevision(committed.revision);
      pendingSave.current = null;
      setSavePrompt(null);
    } catch (cause) {
      setSavePrompt(null);
      if (cause instanceof PanelSetupApiError && (cause.status === 400 || cause.status === 409) &&
          pendingSave.current && !pendingSave.current.resultRevision) {
        try {
          await removePendingMutation(pendingSave.current.operationId);
          onOperationResolved(pendingSave.current.operationId);
          pendingSave.current = null;
          setOperationError({
            title: "Panel setup could not be saved",
            error: cause,
            message: "The save was rejected. Your changes remain; correct them and confirm a new save.",
          });
        } catch (journalError) {
          reportOperationError("Pending operation could not be cleared", journalError,
            "The rejected save remains pending because its local journal could not be updated.");
        }
        return;
      }
      if (cause instanceof PanelSetupApiError && cause.status === 412 &&
          pendingSave.current && !pendingSave.current.resultRevision) {
        try {
          const collection = await getPanelSetups();
          setConflict({
            operationId: pendingSave.current.operationId,
            remote: collection.panels.find((item) => item.id === panel.id) ?? null,
          });
          setConflictOpen(true);
          onDeleteDialogChange(true);
          return;
        } catch (readError) {
          reportOperationError("Panel conflict could not be loaded", readError,
            "The current server state could not be loaded. Choose Save to retry the same operation.");
          return;
        }
      }
      setOperationError({
        title: "Panel setup could not be saved",
        error: cause instanceof Error ? cause : new Error("Save could not be confirmed.", { cause }),
        message: cause instanceof PanelSetupApiError && cause.status === 412
          ? "This panel changed on the server. Your changes and the pending operation are retained."
          : "The save could not be confirmed. Your changes remain; choose Save to retry the same operation.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        inert={setupLoading || restoringActivity || axisRefreshing || !!savePrompt || !!operationError || errorDialogVisible || filePickerState !== "closed"}
        aria-busy={setupLoading || restoringActivity || axisRefreshing || saving || filePickerState !== "closed"}
      >
          <DataPanel
            setup={panelSetup}
            selected={selected}
            onSelect={onSelect}
            label={panel.label}
            saving={saving}
            onDelete={handleDelete}
            dataAreaRef={dataAreaRef}
            onGeometryChange={(geometry) =>
              setPanelSetup((current) => ({
                ...current,
                xPx: Math.round(geometry.xPx),
                yPx: Math.round(geometry.yPx),
                widthPx: Math.round(geometry.widthPx),
                heightPx: Math.round(geometry.heightPx),
              }))
            }
            selectedFileName={selectedFileName}
            warnings={[
              ...(activity?.warnings.map(describeWarning) ?? []),
              ...axisWarnings.map(describeAxisWarning),
              ...(panelSource.status === "unavailable" ? [
                reloadHandle
                  ? "The saved activity file is unavailable. Reload the activity to allow access, or select the file again."
                  : "The saved activity file is unavailable. Select the file again.",
              ] : []),
            ]}
            fileInputRef={fileInputRef}
            onOpenFilePicker={handleOpenFilePicker}
            onFilePickerClosed={handleFilePickerClosed}
            title={titleEditing ? titleDraft : panelSetup.title}
            titleEditing={titleEditing}
            onTitleChange={setTitleDraft}
            onTitleFinishEditing={handleTitleFinishEditing}
            chart={
              <>
                {axisRefreshErrorMessage && (
                  <div className="axis-refresh-error" role="alert">
                    <p>{axisRefreshErrorMessage}</p>
                    <button type="button" disabled={axisRefreshing} onClick={handleRetryAxisRefresh}>
                      Retry chart refresh
                    </button>
                  </div>
                )}
                {panelSource.status === "unavailable" && reloadHandle && (
                  <button className="activity-reload" type="button" disabled={restoringActivity} onClick={() => void handleReloadActivity()}>
                    Reload activity
                  </button>
                )}
                {state.status === "loading" && (
                  <p className="activity-loading" role="status">
                    Validating activity file...
                  </p>
                )}
                {activity && axisSelection.horizontalDataField !== null &&
                  axisSelection.verticalDataField !== null && axisWarnings.length === 0 && currentProjection && (
                    <GenericDataChart activity={activity} selection={axisSelection} points={currentProjection.points} />
                  )}
              </>
            }
            onFileSelected={handleFileSelected}
            onEditTitle={handleEditTitle}
            axisSelection={axisSelection}
            axisValuesDisabled={!activity || state.status === "loading" || axisRefreshing}
            axisRefreshBusy={axisRefreshing}
            axisRefreshError={axisRefreshErrorMessage}
            onAxisSelectionSave={handleAxisSelectionSave}
            onAxisDialogClose={() => setAxisRefreshError(null)}
            onSave={handleSave}
          />
      </div>
      {setupLoading && <p className="activity-screen__setup-loading" role="status">Loading panel setup...</p>}
      {restoringActivity && <p className="activity-screen__setup-loading" role="status">Restoring saved activity...</p>}
      {axisRefreshing && <p className="activity-screen__setup-loading" role="status">Refreshing chart...</p>}
      {savePrompt && <SaveConfirmation busy={saving} onConfirm={() => void confirmSave()} onDecline={() => setSavePrompt(null)} />}
      {deleteOpen && (
        <DeletePanelDialog label={panel.label} dirty={dirty} busy={deleting} error={deleteError}
          onConfirm={() => void confirmDelete()} onClose={closeDeleteDialog} />
      )}
      {conflictOpen && conflict && (
        <ConflictResolutionDialog dirty={dirty} busy={resolvingConflict} error={conflictError}
          onKeep={() => void resolveConflict(true)} onAccept={() => void resolveConflict(false)}
          onClose={() => {
            setConflictOpen(false);
            onDeleteDialogChange(false);
            if (returnFocus.current?.isConnected) window.setTimeout(() => returnFocus.current?.focus(), 0);
          }} />
      )}
      {operationError && (
        <ImportError
          error={operationError.error}
          title={operationError.title}
          message={operationError.message}
          onDismiss={() => setOperationError(null)}
        />
      )}
      {filePickerState !== "closed" && createPortal(
        <div
          className="activity-screen__file-picker-backdrop"
          data-testid="file-picker-backdrop"
          aria-hidden="true"
        />, document.body,
      )}
      {filePickerState === "opening" && createPortal(
        <div
          className="activity-screen__file-picker-loading"
          role="status"
          aria-label="Opening activity file picker"
        >
          <span className="activity-screen__loading-icon" aria-hidden="true" />
        </div>, document.body,
      )}
      {state.status === "error" && errorDialogVisible && !operationError && !savePrompt && (
        <ImportError
          error={state.error}
          onDismiss={() => setDismissedErrorRequestId(state.requestId)}
        />
      )}
    </>
  );
}
