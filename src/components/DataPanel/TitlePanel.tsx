import type { KeyboardEvent } from "react";
import {
  normalizePanelTitle,
  truncatePanelTitle,
} from "../../domain/panelSetup.ts";

interface TitlePanelProps {
  title: string;
  selected: boolean;
  editing: boolean;
  onChange: (title: string) => void;
  onFinishEditing: () => void;
}

export function TitlePanel({
  title,
  selected,
  editing,
  onChange,
  onFinishEditing,
}: TitlePanelProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      onFinishEditing();
    }
  }

  return (
    <header
      className={[
        "data-panel__title",
        selected ? "data-panel__title--selected" : "",
        editing ? "data-panel__title--editing" : "",
      ].filter(Boolean).join(" ")}
    >
      {editing ? (
        <input
          className="data-panel__title-input"
          aria-label="Data panel title"
          value={title}
          autoFocus
          maxLength={200}
          onChange={(event) =>
            onChange(normalizePanelTitle(event.currentTarget.value))
          }
          onBlur={onFinishEditing}
          onKeyDown={handleKeyDown}
        />
      ) : title ? (
        <h2 className="data-panel__title-text">
          {truncatePanelTitle(title, 200)}
        </h2>
      ) : null}
    </header>
  );
}
