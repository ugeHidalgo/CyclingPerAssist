import { useEffect, useRef, type KeyboardEvent } from "react";

interface SaveConfirmationProps {
  busy: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}

export function SaveConfirmation({ busy, onConfirm, onDecline }: SaveConfirmationProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const declineRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (busy) dialogRef.current?.focus();
    else confirmRef.current?.focus();
  }, [busy]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!busy) onDecline();
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (busy) dialogRef.current?.focus();
      else (document.activeElement === confirmRef.current ? declineRef.current : confirmRef.current)?.focus();
    }
  }

  return (
    <div className="save-backdrop">
      <section
        className="save-dialog"
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="save-title"
        aria-describedby="save-description"
        tabIndex={-1}
        ref={dialogRef}
        onKeyDown={handleKeyDown}
      >
        <h2 id="save-title">Save panel setup</h2>
        <p id="save-description">Save the current panel setup? Activity files remain on your device.</p>
        {busy && <p role="status">Saving panel setup...</p>}
        <button className="save-dialog__confirm" type="button" disabled={busy} ref={confirmRef} onClick={onConfirm}>
          Confirm save
        </button>
        <button className="save-dialog__decline" type="button" disabled={busy} ref={declineRef} onClick={onDecline}>
          Cancel
        </button>
      </section>
    </div>
  );
}
