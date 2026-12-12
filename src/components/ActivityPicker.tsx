import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type Ref,
} from "react";

interface ActivityPickerProps {
  onFileSelected: (file: File) => void;
  onFilePickerClosed?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  selectedFileName?: string | null;
  onFileNameSelected?: (fileName: string) => void;
}

export function ActivityPicker({
  onFileSelected,
  onFilePickerClosed,
  inputRef,
  selectedFileName: selectedFileNameProp,
  onFileNameSelected,
}: ActivityPickerProps) {
  const inputId = useId();
  const [selectedFileName, setSelectedFileName] = useState(selectedFileNameProp ?? "");
  const internalInputRef = useRef<HTMLInputElement>(null);
  const assignInputRef = useCallback((element: HTMLInputElement | null) => {
    internalInputRef.current = element;
    if (typeof inputRef === "function") {
      inputRef(element);
    } else if (inputRef) {
      inputRef.current = element;
    }
  }, [inputRef]);

  useEffect(() => {
    const input = internalInputRef.current;
    if (!input || !onFilePickerClosed) return;

    input.addEventListener("cancel", onFilePickerClosed);
    return () => input.removeEventListener("cancel", onFilePickerClosed);
  }, [onFilePickerClosed]);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) {
      return;
    }

    onFilePickerClosed?.();
    setSelectedFileName(file.name);
    onFileNameSelected?.(file.name);
    event.currentTarget.value = "";
    onFileSelected(file);
  }

  return (
    <section className="activity-picker">
      <label htmlFor={inputId}>Activity file</label>
      <input
        ref={assignInputRef}
        id={inputId}
        type="file"
        onChange={handleChange}
      />
      {selectedFileNameProp === undefined && (
        <p className="activity-picker__selection" aria-live="polite">
          {selectedFileName
            ? `Selected file: ${selectedFileName}`
            : "No file selected"}
        </p>
      )}
    </section>
  );
}
