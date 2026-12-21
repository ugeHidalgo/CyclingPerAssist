import { useEffect, useRef, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

interface PanelListDialogProps {
  panels: Array<{ id: string; label: string; title: string }>;
  onSelect: (id: string) => void;
  onClose: () => void;
}

export function PanelListDialog({ panels, onSelect, onClose }: PanelListDialogProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { cancelRef.current?.focus(); }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Tab") {
      const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      const first = buttons[0];
      const last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  return createPortal(
    <div className="panel-list-backdrop">
      <section ref={dialogRef} className="panel-list-dialog" role="dialog" aria-modal="true"
        aria-labelledby="panel-list-title" onKeyDown={handleKeyDown}>
        <h2 id="panel-list-title">Data Panels</h2>
        {panels.length === 0 ? <p>No data panels available.</p> : (
          <ul className="panel-list-dialog__list">
            {panels.map((panel) => (
              <li key={panel.id}>
                <button type="button" onClick={() => onSelect(panel.id)}>
                  {panel.label}{panel.title ? ` — ${panel.title}` : ""}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button ref={cancelRef} type="button" onClick={onClose}>Cancel</button>
      </section>
    </div>,
    document.body,
  );
}
