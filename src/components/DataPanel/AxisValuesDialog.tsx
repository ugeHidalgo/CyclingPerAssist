import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { AxisSelection } from "../../domain/activity.ts";
import {
  HORIZONTAL_AXIS_FIELDS,
  VERTICAL_AXIS_FIELDS,
} from "../../domain/axisFields.ts";

interface AxisValuesDialogProps {
  selection: AxisSelection;
  busy: boolean;
  errorMessage: string | null;
  onSave: (selection: AxisSelection) => Promise<boolean>;
  onClose: () => void;
}

export function AxisValuesDialog({
  selection,
  busy,
  errorMessage,
  onSave,
  onClose,
}: AxisValuesDialogProps) {
  const [draft, setDraft] = useState<AxisSelection>(selection);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const horizontalSelectRef = useRef<HTMLSelectElement>(null);
  const verticalSelectRef = useRef<HTMLSelectElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const isBusy = busy || saving;
  const hasCompleteDraft = draft.horizontalDataField !== null && draft.verticalDataField !== null;

  useEffect(() => {
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    return () => {
      if (previouslyFocusedRef.current?.isConnected) {
        previouslyFocusedRef.current.focus();
      }
    };
  }, []);

  useEffect(() => {
    if (isBusy) closeButtonRef.current?.focus();
  }, [isBusy]);

  async function applyDraft() {
    if (!hasCompleteDraft || isBusy) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (await onSave(draft)) onClose();
    } catch (cause) {
      setSaveError(cause instanceof Error && cause.message ? cause.message : "The chart could not be refreshed.");
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!isBusy) onClose();
      return;
    }

    if (event.key !== "Tab") return;
    const focusable = [
      closeButtonRef.current,
      horizontalSelectRef.current,
      verticalSelectRef.current,
      retryButtonRef.current,
      saveButtonRef.current,
    ].filter(
      (element): element is HTMLButtonElement | HTMLSelectElement =>
        element !== null && !element.disabled,
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const refreshError = errorMessage ?? saveError;

  return createPortal(
    <div className="axis-values-backdrop">
      <section
        className="axis-values-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="axis-values-title"
        aria-busy={isBusy}
        onKeyDown={handleKeyDown}
      >
        <button
          ref={closeButtonRef}
          className="axis-values-dialog__close"
          type="button"
          aria-label="X"
          title="Close"
          aria-disabled={isBusy}
          onClick={() => {
            if (!isBusy) onClose();
          }}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
            <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        <h2 id="axis-values-title">Axis Values</h2>
        <label className="axis-values-dialog__field">
          <span>Horiz.</span>
          <select
            ref={horizontalSelectRef}
            aria-label="Horiz."
            value={draft.horizontalDataField ?? ""}
            disabled={isBusy}
            onChange={(event) => {
              setSaveError(null);
              setDraft((current) => ({ ...current, horizontalDataField: event.target.value || null }));
            }}
          >
            <option value="">Select a field</option>
            {HORIZONTAL_AXIS_FIELDS.map((field) => (
              <option key={field.id} value={field.id}>
                {field.label}{field.unit ? ` (${field.unit})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="axis-values-dialog__field">
          <span>Vert.</span>
          <select
            ref={verticalSelectRef}
            aria-label="Vert."
            value={draft.verticalDataField ?? ""}
            disabled={isBusy}
            onChange={(event) => {
              setSaveError(null);
              setDraft((current) => ({ ...current, verticalDataField: event.target.value || null }));
            }}
          >
            <option value="">Select a field</option>
            {[...new Set(VERTICAL_AXIS_FIELDS.map((field) => field.category))].map((category) => (
              <optgroup key={category} label={category}>
                {VERTICAL_AXIS_FIELDS.filter((field) => field.category === category).map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.label}{field.unit ? ` (${field.unit})` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {isBusy && <p className="axis-values-dialog__status" role="status">Refreshing chart...</p>}
        {refreshError && <p className="axis-values-dialog__error" role="alert">{refreshError}</p>}
        {refreshError && (
          <button
            ref={retryButtonRef}
            className="axis-values-dialog__retry"
            type="button"
            disabled={isBusy || !hasCompleteDraft}
            onClick={() => void applyDraft()}
          >
            Retry chart refresh
          </button>
        )}
        <footer className="axis-values-dialog__actions">
          <button
            ref={saveButtonRef}
            className="axis-values-dialog__save"
            type="button"
            disabled={isBusy || !hasCompleteDraft}
            onClick={() => void applyDraft()}
          >
            Save
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
