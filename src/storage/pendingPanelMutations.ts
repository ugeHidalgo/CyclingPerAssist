export interface PendingMutation {
  operationId: string;
  panelId: string;
  method: "PUT" | "DELETE";
  precondition: string;
  request: Record<string, unknown> | null;
  localSnapshot?: Record<string, unknown>;
  localBaseline?: Record<string, unknown>;
}

const prefix = "cycling-panel-mutation:";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function validate(entry: unknown): asserts entry is PendingMutation {
  if (!isRecord(entry) || !hasKeys(entry, [
        "operationId", "panelId", "method", "precondition", "request",
        ...(entry.localSnapshot === undefined ? [] : ["localSnapshot"]),
        ...(entry.localBaseline === undefined ? [] : ["localBaseline"]),
      ]) ||
      typeof entry.operationId !== "string" || !uuid.test(entry.operationId) ||
      typeof entry.panelId !== "string" || !uuid.test(entry.panelId) ||
      (entry.method !== "PUT" && entry.method !== "DELETE") ||
      typeof entry.precondition !== "string" ||
      !(entry.precondition === "*" || /^"[0-9a-f-]{36}"$/i.test(entry.precondition) &&
        uuid.test(entry.precondition.slice(1, -1)))) {
    throw new Error("Invalid pending panel operation.");
  }
  if (entry.method === "DELETE") {
    if (entry.request !== null || entry.precondition === "*")
      throw new Error("Invalid pending panel deletion.");
    if (entry.localBaseline !== undefined && entry.localSnapshot === undefined)
      throw new Error("Invalid pending panel deletion baseline.");
    for (const snapshot of [entry.localSnapshot, entry.localBaseline]) {
      if (snapshot === undefined) continue;
      validate({
        operationId: entry.operationId, panelId: entry.panelId, method: "PUT",
        precondition: entry.precondition, request: snapshot,
      });
    }
    return;
  }
  if (entry.localSnapshot !== undefined || entry.localBaseline !== undefined) throw new Error("Invalid pending panel save.");
  const request = entry.request;
  if (!isRecord(request) || !hasKeys(request, [
    "title", "x", "y", "width", "height", "horizontalDataField", "verticalDataField", "source",
  ]) || typeof request.title !== "string" || request.title.length > 200 ||
      typeof request.x !== "number" || typeof request.y !== "number" ||
      typeof request.width !== "number" || typeof request.height !== "number" ||
      !Number.isInteger(request.x) || !Number.isInteger(request.y) ||
      !Number.isInteger(request.width) || !Number.isInteger(request.height) ||
      request.x < 0 || request.y < 0 || request.width < 200 || request.height < 200 ||
      !(request.horizontalDataField === null || typeof request.horizontalDataField === "string") ||
      !(request.verticalDataField === null || typeof request.verticalDataField === "string")) {
    throw new Error("Invalid pending panel metadata.");
  }
  const source = request.source;
  if (source !== null && (!isRecord(source) || !hasKeys(source, ["fileName", "handleId"]) ||
      typeof source.fileName !== "string" || source.fileName.length === 0 ||
      /[/\\]|^[a-z]:/i.test(source.fileName) ||
      !(source.handleId === null || typeof source.handleId === "string" && uuid.test(source.handleId)))) {
    throw new Error("Invalid pending panel source.");
  }
}

export async function storePendingMutation(entry: PendingMutation): Promise<void> {
  validate(entry);
  const key = prefix + entry.operationId;
  const value = JSON.stringify(entry);
  const previous = localStorage.getItem(key);
  if (previous !== null && previous !== value)
    throw new Error("A different pending operation already uses this ID.");
  localStorage.setItem(key, value);
}

export async function listPendingMutations(): Promise<PendingMutation[]> {
  if (typeof localStorage.length !== "number") throw new Error("Storage unavailable.");
  const entries: PendingMutation[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const value = localStorage.getItem(key);
    if (value === null) throw new Error("A pending panel operation disappeared while reading.");
    const entry: unknown = JSON.parse(value);
    validate(entry);
    if (key !== prefix + entry.operationId) throw new Error("Invalid pending panel operation key.");
    entries.push(entry);
  }
  return entries;
}

export async function removePendingMutation(operationId: string): Promise<void> {
  if (!uuid.test(operationId)) throw new Error("Invalid pending panel operation ID.");
  localStorage.removeItem(prefix + operationId);
}
