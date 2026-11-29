import { useEffect, useRef, type KeyboardEvent } from "react";

interface DropdownMenuProps {
  items: Array<{ label: string; onSelect?: () => void; checked?: boolean }>;
  initialFocus: "first" | "last";
  onClose: () => void;
  className?: string;
}

export function DropdownMenu({
  items,
  initialFocus,
  onClose,
  className = "",
}: DropdownMenuProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    (initialFocus === "last" ? refs.current.at(-1) : refs.current[0])?.focus();
  }, [initialFocus]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = refs.current.findIndex((item) => item === document.activeElement);
    let next: number;
    switch (event.key) {
      case "ArrowDown": next = (index + 1) % items.length; break;
      case "ArrowUp": next = (index - 1 + items.length) % items.length; break;
      case "Home": next = 0; break;
      case "End": next = items.length - 1; break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    refs.current[next]?.focus();
  }

  return (
    <div className={`options-panel__menu ${className}`} role="menu" onKeyDown={handleKeyDown}>
      {items.map((item, index) => (
        <button
          key={item.label}
          ref={(element) => { refs.current[index] = element; }}
          type="button"
          role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
          aria-checked={item.checked}
          className="options-panel__menu-item"
          onClick={() => {
            onClose();
            item.onSelect?.();
          }}
        >
          {item.checked !== undefined && (
            <svg
              className="options-panel__menu-check"
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              style={{ visibility: item.checked ? "visible" : "hidden" }}
            >
              <path d="M2 8l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          )}
          {item.label}
        </button>
      ))}
    </div>
  );
}
