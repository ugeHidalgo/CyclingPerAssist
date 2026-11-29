export interface ActivityFileHandleStoreError extends Error {
  readonly code: "unsupported" | "storage";
}

export function supportsPersistentActivityFileHandles(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.showOpenFilePicker === "function" &&
    typeof window.indexedDB !== "undefined"
  );
}

export function createActivityHandleId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") {
    throw new Error("The browser cannot generate a secure activity handle identifier.");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("cycling-performance-assistant", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("activity-file-handles");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function storeActivityFileHandle(
  handleId: string,
  handle: FileSystemFileHandle,
): Promise<void> {
  if (!supportsPersistentActivityFileHandles()) {
    throw Object.assign(new Error("Persistent file handles are not supported."), {
      code: "unsupported",
    }) as ActivityFileHandleStoreError;
  }

  try {
    const database = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction("activity-file-handles", "readwrite");
        transaction.objectStore("activity-file-handles").put(handle, handleId);
        transaction.oncomplete = () => resolve();
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  } catch (error) {
    throw Object.assign(
      new Error("The browser-local file handle could not be stored.", {
        cause: error,
      }),
      { code: "storage" },
    ) as ActivityFileHandleStoreError;
  }
}

export async function getActivityFileHandle(
  handleId: string,
): Promise<FileSystemFileHandle | null> {
  const database = await openDatabase();
  return new Promise<FileSystemFileHandle | null>((resolve, reject) => {
    const transaction = database.transaction("activity-file-handles", "readonly");
    const request = transaction.objectStore("activity-file-handles").get(handleId);
    request.onsuccess = () =>
      resolve((request.result as FileSystemFileHandle | undefined) ?? null);
    request.onerror = () => reject(request.error);
  }).finally(() => database.close());
}

export async function removeActivityFileHandle(handleId: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction("activity-file-handles", "readwrite");
    transaction.objectStore("activity-file-handles").delete(handleId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}
declare global {
  interface Window {
    showOpenFilePicker?: () => Promise<FileSystemFileHandle[]>;
  }
}

export interface AuthorizedActivityFileHandle extends FileSystemFileHandle {
  queryPermission(options: { mode: "read" }): Promise<PermissionState>;
}

export function canCheckActivityReadPermission(handle: FileSystemFileHandle): handle is AuthorizedActivityFileHandle {
  return "queryPermission" in handle && typeof handle.queryPermission === "function";
}

export interface RequestableActivityFileHandle extends AuthorizedActivityFileHandle {
  requestPermission(options: { mode: "read" }): Promise<PermissionState>;
}

export function canRequestActivityReadPermission(handle: FileSystemFileHandle): handle is RequestableActivityFileHandle {
  return canCheckActivityReadPermission(handle) &&
    "requestPermission" in handle && typeof handle.requestPermission === "function";
}
