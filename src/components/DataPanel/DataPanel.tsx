import { useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { AxisSelection } from "../../domain/activity.ts";
import { AxisValuesDialog } from "./AxisValuesDialog.tsx";
import {
  dragPanel,
  resizePanel,
  type PanelResizeDirection,
  type PanelSetup,
} from "../../domain/panelSetup.ts";
import { OptionsPanel } from "./OptionsPanel.tsx";
import { TitlePanel } from "./TitlePanel.tsx";

interface DataPanelProps {
  setup: PanelSetup;
  selected: boolean;
  onSelect: () => void;
  label: string;
  saving: boolean;
  onDelete: () => void;
  dataAreaRef: RefObject<HTMLDivElement | null>;
  onGeometryChange: (setup: PanelSetup) => void;
  selectedFileName: string | null;
  warnings: string[];
  fileInputRef: RefObject<HTMLInputElement | null>;
  onOpenFilePicker: () => void;
  onFilePickerClosed: () => void;
  title: string;
  titleEditing: boolean;
  onTitleChange: (title: string) => void;
  onTitleFinishEditing: () => void;
  chart: ReactNode;
  onFileSelected: (file: File) => void;
  onEditTitle: () => void;
  axisSelection: AxisSelection;
  axisValuesDisabled: boolean;
  axisRefreshBusy: boolean;
  axisRefreshError: string | null;
  onAxisSelectionSave: (selection: AxisSelection) => Promise<boolean>;
  onAxisDialogClose: () => void;
  onSave: () => void;
}

export function DataPanel({
  setup,
  selected,
  onSelect,
  label,
  saving,
  onDelete,
  dataAreaRef,
  onGeometryChange,
  selectedFileName,
  warnings,
  fileInputRef,
  onOpenFilePicker,
  onFilePickerClosed,
  title,
  titleEditing,
  onTitleChange,
  onTitleFinishEditing,
  chart,
  onFileSelected,
  onEditTitle,
  axisSelection,
  axisValuesDisabled,
  axisRefreshBusy,
  axisRefreshError,
  onAxisSelectionSave,
  onAxisDialogClose,
  onSave,
}: DataPanelProps) {
  const [axisValuesOpen, setAxisValuesOpen] = useState(false);
  const interaction = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    setup: PanelSetup;
    direction: PanelResizeDirection | "move";
  } | null>(null);

  function resizeDirection(event: PointerEvent<HTMLElement>): PanelResizeDirection | null {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) return null;
    const left = event.clientX - bounds.left <= 3;
    const right = bounds.right - event.clientX <= 3;
    const top = event.clientY - bounds.top <= 3;
    const bottom = bounds.bottom - event.clientY <= 3;
    if (top && left) return "top-left";
    if (top && right) return "top-right";
    if (bottom && left) return "bottom-left";
    if (bottom && right) return "bottom-right";
    if (left) return "left";
    if (right) return "right";
    if (top) return "top";
    if (bottom) return "bottom";
    return null;
  }

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    if (event.target instanceof Element && event.target.closest(".data-panel__delete")) return;
    if (!event.isPrimary || event.button !== 0 || !dataAreaRef.current) return;
    const direction = resizeDirection(event);
    const target = event.target;
    const isTitle = target instanceof Element && target.closest(".data-panel__title");
    if (!direction && (!isTitle || titleEditing)) return;

    event.preventDefault();
    interaction.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      setup,
      direction: direction ?? "move",
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    const active = interaction.current;
    if (!active || active.pointerId !== event.pointerId) {
      const direction = resizeDirection(event);
      const cursors: Record<PanelResizeDirection, string> = {
        left: "ew-resize", right: "ew-resize",
        top: "ns-resize", bottom: "ns-resize",
        "top-left": "nwse-resize", "bottom-right": "nwse-resize",
        "top-right": "nesw-resize", "bottom-left": "nesw-resize",
      };
      const target = event.target;
      const isTitle = target instanceof Element && target.closest(".data-panel__title");
      event.currentTarget.style.cursor = direction
        ? cursors[direction]
        : isTitle && !titleEditing ? "grab" : "";
      return;
    }

    const bounds = dataAreaRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const area = { widthPx: bounds.width, heightPx: bounds.height };
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    onGeometryChange(
      active.direction === "move"
        ? dragPanel(active.setup, dx, dy, area)
        : resizePanel(active.setup, active.direction, dx, dy, area),
    );
  }

  return (
    <section
      className="data-panel"
      aria-label="Data Panel"
      onFocusCapture={(event) => {
        if (event.currentTarget.contains(event.target) && !event.target.closest(".data-panel__delete")) onSelect();
      }}
      onPointerDown={handlePointerDown}
      onPointerDownCapture={(event) => {
        if (event.isPrimary && event.button === 0 && event.target instanceof Element &&
            !event.target.closest(".data-panel__delete") && event.currentTarget.contains(event.target)) onSelect();
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => {
        if (interaction.current?.pointerId === event.pointerId) {
          interaction.current = null;
        }
      }}
      onPointerCancel={(event) => {
        if (interaction.current?.pointerId === event.pointerId) {
          interaction.current = null;
        }
      }}
      onLostPointerCapture={(event) => {
        if (interaction.current?.pointerId === event.pointerId) {
          interaction.current = null;
        }
      }}
      onPointerLeave={(event) => {
        if (!interaction.current) event.currentTarget.style.cursor = "";
      }}
      style={{
        left: setup.xPx,
        top: setup.yPx,
        width: setup.widthPx,
        height: setup.heightPx,
      }}
    >
      <TitlePanel
        title={title}
        selected={selected}
        editing={titleEditing}
        onChange={onTitleChange}
        onFinishEditing={onTitleFinishEditing}
      />
      <button type="button" className="data-panel__delete" aria-label={`Delete ${label}`}
        onClick={onDelete}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
          <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {saving && <span className="data-panel__saving" role="status">Saving {label}...</span>}
      <div className="data-panel__chart">{chart}</div>
      <OptionsPanel
        selectedFileName={selectedFileName}
        warnings={warnings}
        fileInputRef={fileInputRef}
        onOpenFilePicker={onOpenFilePicker}
        onFilePickerClosed={onFilePickerClosed}
        onFileSelected={onFileSelected}
        onEditTitle={onEditTitle}
        axisValuesDisabled={axisValuesDisabled}
        onOpenAxisValues={() => setAxisValuesOpen(true)}
        onSave={onSave}
      />
      {axisValuesOpen && (
        <AxisValuesDialog
          selection={axisSelection}
          busy={axisRefreshBusy}
          errorMessage={axisRefreshError}
          onSave={onAxisSelectionSave}
          onClose={() => {
            setAxisValuesOpen(false);
            onAxisDialogClose();
          }}
        />
      )}
    </section>
  );
}
