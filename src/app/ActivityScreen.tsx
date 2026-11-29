import { useEffect, useReducer, useRef, useState } from "react";
import { parseFitActivity } from "../adapters/fitActivity.ts";
import { DataPanel } from "../components/DataPanel/DataPanel.tsx";
import { ImportError } from "../components/ImportError.tsx";
import { SpeedChart } from "../components/SpeedChart.tsx";
import { AreaDataTitle } from "../components/AreaDataTitle.tsx";
import { AboutDialog } from "../components/AboutDialog.tsx";
import type { ActivityWarning } from "../domain/activity.ts";
import { ActivityImportError } from "../domain/importError.ts";
import {
  initialImportState,
  transitionImportState,
} from "../domain/importState.ts";
import {
  clampPanelPosition,
  createDefaultPanelSetup,
  normalizePanelTitle,
  type PanelSetup,
  type PanelSourceState,
} from "../domain/panelSetup.ts";

function toImportError(error: unknown): ActivityImportError {
  if (error instanceof ActivityImportError) {
    return error;
  }

  return new ActivityImportError("invalid", { cause: error });
}

function describeWarning(warning: ActivityWarning): string {
  const recordLabel = warning.count === 1 ? "record" : "records";

  if (warning.type === "omitted-timestamp-less-records") {
    return `Omitted ${warning.count} ${recordLabel} without timestamps.`;
  }

  return `Speed is missing from ${warning.count} ${recordLabel}; the chart shows a gap.`;
}

export function ActivityScreen() {
  const [state, dispatch] = useReducer(
    transitionImportState,
    initialImportState,
  );
  const requestId = useRef(0);
  const dataAreaRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedPanel = useRef(false);
  const [filePickerState, setFilePickerState] = useState<
    "closed" | "opening" | "open"
  >("closed");
  const [panelSetup, setPanelSetup] = useState<PanelSetup>(() =>
    createDefaultPanelSetup({ widthPx: 800, heightPx: 600 }),
  );
  const [panelSource, setPanelSource] = useState<PanelSourceState>({
    status: "none",
  });
  const [dismissedErrorRequestId, setDismissedErrorRequestId] = useState<
    number | null
  >(null);
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [gridVisible, setGridVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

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
          setPanelSetup((current) => ({
            ...current,
            ...createDefaultPanelSetup(area),
            title: current.title,
            source: current.source,
          }));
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

  function handleFileSelected(file: File) {
    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;
    const previousSource = panelSource;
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

    void importFile(file, currentRequestId, previousSource);
  }

  function handleOpenFilePicker() {
    const fileInput = fileInputRef.current;
    if (!fileInput) {
      throw new Error("The activity file picker is not available.");
    }

    setFilePickerState("opening");
    fileInput.click();
  }

  function handleFilePickerClosed() {
    setFilePickerState("closed");
  }

  async function importFile(
    file: File,
    currentRequestId: number,
    previousSource: PanelSourceState,
  ) {
    let data: ArrayBuffer;
    try {
      data = await file.arrayBuffer();
    } catch (error) {
      if (requestId.current === currentRequestId) {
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
      }
      dispatch({
        type: "failure",
        requestId: currentRequestId,
        error: new ActivityImportError("read", { cause: error }),
      });
      return;
    }

    try {
      const activity = await parseFitActivity(file.name, data);
      dispatch({ type: "success", requestId: currentRequestId, activity });
    } catch (error) {
      if (requestId.current === currentRequestId) {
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
      }
      dispatch({
        type: "failure",
        requestId: currentRequestId,
        error: toImportError(error),
      });
    }
  }

  const activity = state.status === "empty" ? null : state.activity;
  const errorDialogVisible =
    state.status === "error" &&
    state.requestId !== dismissedErrorRequestId;
  const selectedFileName =
    panelSource.status === "none" ? null : panelSource.fileName;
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

  return (
    <main className="activity-screen">
      <div
        className="activity-screen__content"
        inert={aboutOpen || errorDialogVisible || filePickerState !== "closed"}
        aria-busy={filePickerState !== "closed"}
      >
        <AreaDataTitle
          gridVisible={gridVisible}
          onToggleGrid={() => setGridVisible((current) => !current)}
          onOpenAbout={() => setAboutOpen(true)}
        />
        <div
          className={`data-area${gridVisible ? " data-area--grid" : ""}`}
          ref={dataAreaRef}
        >
          <DataPanel
            setup={panelSetup}
            dataAreaRef={dataAreaRef}
            onGeometryChange={(geometry) =>
              setPanelSetup((current) => ({
                ...current,
                xPx: geometry.xPx,
                yPx: geometry.yPx,
                widthPx: geometry.widthPx,
                heightPx: geometry.heightPx,
              }))
            }
            selectedFileName={selectedFileName}
            warnings={activity?.warnings.map(describeWarning) ?? []}
            fileInputRef={fileInputRef}
            onOpenFilePicker={handleOpenFilePicker}
            onFilePickerClosed={handleFilePickerClosed}
            title={titleEditing ? titleDraft : panelSetup.title}
            titleEditing={titleEditing}
            onTitleChange={setTitleDraft}
            onTitleFinishEditing={handleTitleFinishEditing}
            chart={
              <>
                {state.status === "loading" && (
                  <p className="activity-loading" role="status">
                    Validating activity file...
                  </p>
                )}
                {activity && <SpeedChart activity={activity} />}
              </>
            }
            onFileSelected={handleFileSelected}
            onEditTitle={handleEditTitle}
            onSave={() => undefined}
          />
        </div>
      </div>
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {filePickerState !== "closed" && (
        <div
          className="activity-screen__file-picker-backdrop"
          data-testid="file-picker-backdrop"
          aria-hidden="true"
        />
      )}
      {filePickerState === "opening" && (
        <div
          className="activity-screen__file-picker-loading"
          role="status"
          aria-label="Opening activity file picker"
        >
          <span className="activity-screen__loading-icon" aria-hidden="true" />
        </div>
      )}
      {state.status === "error" && errorDialogVisible && (
        <ImportError
          error={state.error}
          onDismiss={() => setDismissedErrorRequestId(state.requestId)}
        />
      )}
    </main>
  );
}
