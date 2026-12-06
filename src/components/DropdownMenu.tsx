import { useEffect, useRef, type KeyboardEvent } from "react";

interface DropdownMenuProps {
  items: Array<{ label: string; onSelect?: () => void; checked?: boolean; disabled?: boolean }>;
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
    const firstOrLast = initialFocus === "last"
      ? items.map((item, index) => ({ item, index })).reverse().find(({ item }) => !item.disabled)?.index
      : items.findIndex((item) => !item.disabled);
    if (firstOrLast !== undefined && firstOrLast >= 0) refs.current[firstOrLast]?.focus();
  }, [initialFocus]);

  function focusEnabledItem(startIndex: number, direction: 1 | -1) {
    for (let offset = 1; offset <= items.length; offset += 1) {
      const next = (startIndex + direction * offset + items.length) % items.length;
      if (!items[next].disabled) {
        refs.current[next]?.focus();
        return;
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = refs.current.findIndex((item) => item === document.activeElement);
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        event.stopPropagation();
        focusEnabledItem(index, 1);
        return;
      case "ArrowUp":
        event.preventDefault();
        event.stopPropagation();
        focusEnabledItem(index, -1);
        return;
      case "Home": {
        const first = items.findIndex((item) => !item.disabled);
        if (first >= 0) refs.current[first]?.focus();
        break;
      }
      case "End": {
        const last = items.map((item, itemIndex) => ({ item, itemIndex }))
          .reverse().find(({ item }) => !item.disabled)?.itemIndex;
        if (last !== undefined) refs.current[last]?.focus();
        break;
      }
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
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
          disabled={item.disabled}
          onClick={() => {
            if (item.disabled) return;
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
