import { useEffect, useRef, type KeyboardEvent } from "react";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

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

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Tab") {
      event.preventDefault();
      closeButtonRef.current?.focus();
    }
  }

  return (
    <div className="about-backdrop">
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        aria-describedby="about-description"
        onKeyDown={handleKeyDown}
      >
        <button
          className="about-dialog__close"
          type="button"
          aria-label="Close"
          ref={closeButtonRef}
          onClick={onClose}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
            <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        <h2 id="about-title">Cycling Performance Assistant</h2>
        <p id="about-description">
          Explore your cycling activities from local FIT files, visualize speed over time,
          and arrange your data panels to review your performance.
        </p>
        <footer className="about-dialog__author">
          <p>Created by Eugenio Hidalgo</p>
          <p>ugeHidalgo@gmail.com</p>
        </footer>
      </section>
    </div>
  );
}
