import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

interface ConflictResolutionDialogProps {
  dirty: boolean;
  busy: boolean;
  error: string | null;
  onKeep: () => void;
  onAccept: () => void;
  onClose: () => void;
}

export function ConflictResolutionDialog({ dirty, busy, error, onKeep, onAccept, onClose }: ConflictResolutionDialogProps) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, [confirmDiscard]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && !busy) {
      event.preventDefault();
      if (confirmDiscard) setConfirmDiscard(false);
      else onClose();
    } else if (event.key === "Tab") {
      const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      if (event.shiftKey && document.activeElement === buttons[0]) {
        event.preventDefault();
        buttons.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === buttons.at(-1)) {
        event.preventDefault();
        buttons[0]?.focus();
      }
    }
  }
  return createPortal(
    <div className="panel-list-backdrop">
      <section ref={dialog} className="panel-list-dialog" role="dialog" aria-modal="true"
        aria-labelledby="panel-conflict-title" onKeyDown={onKeyDown}>
        <h2 id="panel-conflict-title">Panel conflict</h2>
        {confirmDiscard ? (
          <>
            <p>Discard your unsaved changes and accept the server state?</p>
            <button ref={first} type="button" disabled={busy} onClick={onAccept}>Discard changes</button>{" "}
            <button type="button" disabled={busy} onClick={() => setConfirmDiscard(false)}>Cancel</button>
          </>
        ) : (
          <>
            <p>The panel changed on the server. Choose which state to keep.</p>
            <button ref={first} type="button" disabled={busy} onClick={onKeep}>Keep local changes</button>{" "}
            <button type="button" disabled={busy} onClick={() => dirty ? setConfirmDiscard(true) : onAccept()}>
              Accept server state
            </button>{" "}
            <button type="button" disabled={busy} onClick={onClose}>Later</button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>,
    document.body,
  );
}
