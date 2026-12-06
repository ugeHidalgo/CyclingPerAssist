import { useId, useRef, useState, type RefObject } from "react";
import { ActivityPicker } from "../ActivityPicker.tsx";
import { DropdownMenu } from "../DropdownMenu.tsx";

interface OptionsPanelProps {
  selectedFileName: string | null;
  warnings: string[];
  fileInputRef: RefObject<HTMLInputElement | null>;
  onOpenFilePicker: () => void;
  onFilePickerClosed: () => void;
  onFileSelected: (file: File) => void;
  onEditTitle: () => void;
  axisValuesDisabled: boolean;
  onOpenAxisValues: () => void;
  onSave: () => void;
}

export function OptionsPanel({
  selectedFileName,
  warnings,
  fileInputRef,
  onOpenFilePicker,
  onFilePickerClosed,
  onFileSelected,
  onEditTitle,
  axisValuesDisabled,
  onOpenAxisValues,
  onSave,
}: OptionsPanelProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openDirection, setOpenDirection] = useState<"first" | "last">("first");
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const warningId = useId();

  function closeMenuAndRestoreFocus() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  return (
    <section className="options-panel" aria-label="Panel options">
      <ActivityPicker
        inputRef={fileInputRef}
        onFilePickerClosed={onFilePickerClosed}
        onFileSelected={(file) => {
          setMenuOpen(false);
          onFileSelected(file);
        }}
        selectedFileName={selectedFileName}
      />
      <div className="options-panel__controls">
        <button
          ref={menuButtonRef}
          type="button"
          className="options-panel__button"
          aria-label="Options"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((open) => !open)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpenDirection(event.key === "ArrowUp" ? "last" : "first");
              setMenuOpen(true);
            }
          }}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
            <circle cx="4" cy="10" r="1.5" fill="currentColor" />
            <circle cx="10" cy="10" r="1.5" fill="currentColor" />
            <circle cx="16" cy="10" r="1.5" fill="currentColor" />
          </svg>
        </button>
        {menuOpen && (
          <DropdownMenu
            items={[
              { label: "Open file picker", onSelect: onOpenFilePicker },
              { label: "Axis Values", onSelect: onOpenAxisValues, disabled: axisValuesDisabled },
              { label: "Edit title", onSelect: onEditTitle },
              { label: "Save", onSelect: onSave },
            ]}
            initialFocus={openDirection}
            onClose={closeMenuAndRestoreFocus}
          />
        )}
      </div>
      <span className="options-panel__announcement" aria-live="polite">
        {warnings.join(" ")}
      </span>
      {warnings.length > 0 && (
        <div className="options-panel__warning">
          <button
            type="button"
            className="options-panel__button options-panel__warning-button"
            aria-label="Activity warnings"
            aria-describedby={warningId}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
              <path d="M10 2 19 18H1L10 2Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M10 7v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="10" cy="15" r="1" fill="currentColor" />
            </svg>
          </button>
          <div className="options-panel__tooltip" role="tooltip" id={warningId}>
            {warnings.map((warning) => <p key={warning}>{warning}</p>)}
          </div>
        </div>
      )}
      <span className="options-panel__filename" aria-live="polite">
        {selectedFileName ?? "No file selected"}
      </span>
    </section>
  );
}
