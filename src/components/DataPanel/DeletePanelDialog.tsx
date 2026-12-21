import { useEffect, useRef, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

interface DeletePanelDialogProps {
  label: string;
  dirty: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function DeletePanelDialog({ label, dirty, busy, error, onConfirm, onClose }: DeletePanelDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus(); }, []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && !busy) {
      event.preventDefault();
      onClose();
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (!busy) (document.activeElement === cancel.current ? confirm.current : cancel.current)?.focus();
    }
  }

  return createPortal(
    <div className="panel-list-backdrop">
      <section className="panel-list-dialog" role="dialog" aria-modal="true"
        aria-labelledby="delete-panel-title" onKeyDown={onKeyDown}>
        <h2 id="delete-panel-title">Delete {label}</h2>
        <p>Delete {label}? Activity files remain on your device.</p>
        {dirty && <p>This panel has unsaved changes.</p>}
        {error && <p role="alert">{error}</p>}
        <button ref={confirm} type="button" disabled={busy} onClick={onConfirm}>{error ? "Retry" : "Delete"}</button>{" "}
        <button ref={cancel} type="button" disabled={busy} onClick={onClose}>Cancel</button>
      </section>
    </div>,
    document.body,
  );
}
