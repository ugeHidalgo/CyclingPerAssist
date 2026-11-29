import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ActivityPicker } from "../ActivityPicker.tsx";

interface OptionsPanelProps {
  selectedFileName: string | null;
  warnings: string[];
  fileInputRef: RefObject<HTMLInputElement | null>;
  onOpenFilePicker: () => void;
  onFilePickerClosed: () => void;
  onFileSelected: (file: File) => void;
  onEditTitle: () => void;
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
  onSave,
}: OptionsPanelProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [immediateFileName, setImmediateFileName] = useState<string | null>(null);
  const [openDirection, setOpenDirection] = useState<"first" | "last">("first");
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const warningId = useId();
  const displayedFileName = immediateFileName ?? selectedFileName;

  useEffect(() => {
    if (menuOpen) {
      const items = menuItemRefs.current.filter(
        (item): item is HTMLButtonElement => item !== null,
      );
      (openDirection === "last" ? items.at(-1) : items[0])?.focus();
    }
  }, [menuOpen, openDirection]);

  function closeMenuAndRestoreFocus() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = menuItemRefs.current.filter(
      (item): item is HTMLButtonElement => item !== null,
    );
    const currentIndex = items.findIndex(
      (item) => item === document.activeElement,
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items.at(-1)?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenuAndRestoreFocus();
    }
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
        onFileNameSelected={setImmediateFileName}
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
          <div
            className="options-panel__menu"
            role="menu"
            onKeyDown={handleMenuKeyDown}
          >
            <button
              ref={(element) => {
                menuItemRefs.current[0] = element;
              }}
              type="button"
              role="menuitem"
              className="options-panel__menu-item"
              onClick={() => {
                setMenuOpen(false);
                onOpenFilePicker();
              }}
            >
              Open file picker
            </button>
            <button
              ref={(element) => {
                menuItemRefs.current[1] = element;
              }}
              type="button"
              role="menuitem"
              className="options-panel__menu-item"
              onClick={() => {
                setMenuOpen(false);
                onEditTitle();
              }}
            >
              Edit title
            </button>
            <button
              ref={(element) => {
                menuItemRefs.current[2] = element;
              }}
              type="button"
              role="menuitem"
              className="options-panel__menu-item"
              onClick={() => {
                setMenuOpen(false);
                onSave();
              }}
            >
              Save
            </button>
          </div>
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
        {displayedFileName ?? "No file selected"}
      </span>
    </section>
  );
}
