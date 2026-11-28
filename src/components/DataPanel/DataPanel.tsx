import type { ReactNode } from "react";
import type { PanelSetup } from "../../domain/panelSetup.ts";
import { OptionsPanel } from "./OptionsPanel.tsx";
import { TitlePanel } from "./TitlePanel.tsx";

interface DataPanelProps {
  setup: PanelSetup;
  selectedFileName: string | null;
  title: string;
  titleEditing: boolean;
  onTitleChange: (title: string) => void;
  onTitleFinishEditing: () => void;
  chart: ReactNode;
  onFileSelected: (file: File) => void;
  onEditTitle: () => void;
  onSave: () => void;
}

export function DataPanel({
  setup,
  selectedFileName,
  title,
  titleEditing,
  onTitleChange,
  onTitleFinishEditing,
  chart,
  onFileSelected,
  onEditTitle,
  onSave,
}: DataPanelProps) {
  return (
    <section
      className="data-panel"
      aria-label="Data Panel"
      style={{
        left: setup.xPx,
        top: setup.yPx,
        width: setup.widthPx,
        height: setup.heightPx,
      }}
    >
      <TitlePanel
        title={title}
        editing={titleEditing}
        onChange={onTitleChange}
        onFinishEditing={onTitleFinishEditing}
      />
      <div className="data-panel__chart">{chart}</div>
      <OptionsPanel
        selectedFileName={selectedFileName}
        onFileSelected={onFileSelected}
        onEditTitle={onEditTitle}
        onSave={onSave}
      />
    </section>
  );
}
