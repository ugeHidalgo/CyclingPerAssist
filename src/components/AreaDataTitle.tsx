import { useRef, useState, type RefObject } from "react";
import { DropdownMenu } from "./DropdownMenu.tsx";

interface AreaDataTitleProps {
  gridVisible: boolean;
  onToggleGrid: () => void;
  onOpenAbout: () => void;
  onAddPanel: () => void;
  onOpenPanelList: () => void;
  onBringFront: () => void;
  onSendBack: () => void;
  hasSelection: boolean;
  dataPanelButtonRef: RefObject<HTMLButtonElement | null>;
}

export function AreaDataTitle({
  gridVisible, onToggleGrid, onOpenAbout, onAddPanel,
  onOpenPanelList, onBringFront, onSendBack, hasSelection, dataPanelButtonRef,
}: AreaDataTitleProps) {
  const [open, setOpen] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [direction, setDirection] = useState<"first" | "last">("first");
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const menus = [
    { label: "Cycling Performance", items: [{ label: "About Cycling Performance Assistant", onSelect: onOpenAbout }] },
    { label: "Data Panel", items: [
      { label: "Add", onSelect: onAddPanel },
      { label: "Data Panels", onSelect: onOpenPanelList },
      { label: "Bring Front", onSelect: onBringFront, disabled: !hasSelection },
      { label: "Send Back", onSelect: onSendBack, disabled: !hasSelection },
    ] },
    { label: "View", items: [{ label: "Data Area Grid", checked: gridVisible, onSelect: onToggleGrid }] },
  ];

  function close() {
    setOpen(null);
    refs.current[active]?.focus();
  }

  return (
    <nav
      className="area-data-title"
      role="menubar"
      aria-label="Area Data Title"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const next = (active + (event.key === "ArrowRight" ? 1 : menus.length - 1)) % menus.length;
        setActive(next);
        refs.current[next]?.focus();
        if (open !== null) setOpen(next);
      }}
    >
      {menus.map((menu, index) => (
        <div className="options-panel__controls" key={menu.label}>
          <button
            ref={(element) => {
              refs.current[index] = element;
              if (index === 1) dataPanelButtonRef.current = element;
            }}
            type="button"
            role="menuitem"
            className="area-data-title__button"
            tabIndex={active === index ? 0 : -1}
            aria-haspopup="menu"
            aria-expanded={open === index}
            onFocus={() => setActive(index)}
            onClick={() => {
              setDirection("first");
              setOpen(open === index ? null : index);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setDirection(event.key === "ArrowUp" ? "last" : "first");
                setOpen(index);
              } else if (event.key === "Escape") {
                close();
              }
            }}
          >
            {menu.label}
          </button>
          {open === index && (
            <DropdownMenu
              key={menu.label}
              className="area-data-title__menu"
              items={menu.items}
              initialFocus={direction}
              onClose={close}
            />
          )}
        </div>
      ))}
    </nav>
  );
}
