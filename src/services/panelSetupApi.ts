import type { PanelSetup, SavedPanelSetup } from "../domain/panelSetup.ts";
import { HORIZONTAL_AXIS_FIELDS, VERTICAL_AXIS_FIELDS } from "../domain/axisFields.ts";
import { storePendingMutation, type PendingMutation } from "../storage/pendingPanelMutations.ts";

const collectionEndpoint = "/api/v1/panel-setups";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PanelSetupApiError extends Error {
  constructor(message: string, readonly status: number | null = null, options?: ErrorOptions) {
    super(message, options);
    this.name = "PanelSetupApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function validAxisField(value: unknown, fields: readonly { readonly id: string }[]): value is string | null {
  return value === null || (typeof value === "string" && fields.some((field) => field.id === value));
}

function parseSource(source: unknown): PanelSetup["source"] {
  if (source === null) return { fileName: null, handleId: null };
  if (!isRecord(source) || !hasKeys(source, ["fileName", "handleId"]) ||
      typeof source.fileName !== "string" || source.fileName.length === 0 ||
      /[/\\]|^[a-z]:/i.test(source.fileName) ||
      (source.handleId !== null && (typeof source.handleId !== "string" || !uuid.test(source.handleId)))) {
    throw new PanelSetupApiError("Invalid panel source reference.");
  }
  return { fileName: source.fileName, handleId: source.handleId };
}

export function parsePanelMetadata(value: unknown): PanelSetup {
  if (!isRecord(value) || !hasKeys(value, [
    "title", "x", "y", "width", "height", "horizontalDataField", "verticalDataField", "source",
  ]) ||
      typeof value.title !== "string" || value.title.length > 200 ||
      typeof value.x !== "number" || !Number.isInteger(value.x) || value.x < 0 ||
      typeof value.y !== "number" || !Number.isInteger(value.y) || value.y < 0 ||
      typeof value.width !== "number" || !Number.isInteger(value.width) || value.width < 200 ||
      typeof value.height !== "number" || !Number.isInteger(value.height) || value.height < 200 ||
      !validAxisField(value.horizontalDataField, HORIZONTAL_AXIS_FIELDS) ||
      !validAxisField(value.verticalDataField, VERTICAL_AXIS_FIELDS)) {
    throw new PanelSetupApiError("Invalid panel setup metadata.");
  }
  return {
    title: value.title,
    xPx: value.x, yPx: value.y, widthPx: value.width, heightPx: value.height,
    horizontalDataField: value.horizontalDataField,
    verticalDataField: value.verticalDataField,
    source: parseSource(value.source),
  };
}

function parseSetup(value: unknown): SavedPanelSetup {
  if (!isRecord(value) ||
      !hasKeys(value, [
        "id", "ownerId", "title", "x", "y", "width", "height",
        "horizontalDataField", "verticalDataField", "source",
      ]) ||
      typeof value.id !== "string" || !uuid.test(value.id) || value.ownerId !== "default") {
    throw new PanelSetupApiError("The server returned an invalid panel setup identity.");
  }
  return {
    ...parsePanelMetadata({
      title: value.title, x: value.x, y: value.y, width: value.width, height: value.height,
      horizontalDataField: value.horizontalDataField, verticalDataField: value.verticalDataField,
      source: value.source,
    }),
    id: value.id, ownerId: "default",
  };
}

async function request(init?: RequestInit, path = collectionEndpoint): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (cause) {
    throw new PanelSetupApiError("The setup service is unavailable (network error). Please retry.", null, { cause });
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (cause) {
    throw new PanelSetupApiError("The setup service returned an invalid response.", response.status, { cause });
  }
}

async function checkResponse(response: Response): Promise<unknown> {
  const body = await readJson(response);
  if (!response.ok) {
    const message = isRecord(body) && typeof body.title === "string"
      ? `${body.title}${typeof body.detail === "string" ? `. ${body.detail}` : ""}`
      : "The panel setup operation failed. Please retry.";
    throw new PanelSetupApiError(message, response.status);
  }
  return body;
}

export interface VersionedPanelSetup extends SavedPanelSetup {
  readonly revision: string;
}

export async function getPanelSetups(): Promise<{ initialized: boolean; panels: VersionedPanelSetup[] }> {
  const response = await request(undefined, collectionEndpoint);
  const body = await checkResponse(response);
  if (!isRecord(body) || !hasKeys(body, ["initialized", "panels"]) ||
      typeof body.initialized !== "boolean" || !Array.isArray(body.panels) ||
      (!body.initialized && body.panels.length !== 0)) {
    throw new PanelSetupApiError("The server returned an invalid panel collection.");
  }
  const panels = body.panels.map((item): VersionedPanelSetup => {
    if (!isRecord(item) || !hasKeys(item, [
      "id", "ownerId", "revision", "title", "x", "y", "width", "height",
      "horizontalDataField", "verticalDataField", "source",
    ]) || typeof item.revision !== "string" || !uuid.test(item.revision))
      throw new PanelSetupApiError("The server returned an invalid panel revision.");
    const { revision, ...setup } = item;
    return { ...parseSetup(setup), revision };
  });
  if (new Set(panels.map((panel) => panel.id)).size !== panels.length)
    throw new PanelSetupApiError("The server returned duplicate panel identities.");
  return { initialized: body.initialized, panels };
}

export async function replayPendingSave(entry: PendingMutation): Promise<{ revision: string }> {
  if (entry.method !== "PUT" || entry.request === null)
    throw new PanelSetupApiError("A pending save is required.");
  parsePanelMetadata(entry.request);
  await storePendingMutation(entry);
  const response = await request({
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": entry.operationId,
      [entry.precondition === "*" ? "If-None-Match" : "If-Match"]: entry.precondition,
    },
    body: JSON.stringify(entry.request),
  }, `${collectionEndpoint}/${entry.panelId}`);
  if (!response.ok) {
    await checkResponse(response);
    throw new PanelSetupApiError("The panel setup operation failed.", response.status);
  }
  const revision = response.headers.get("Panel-Revision");
  if (response.status !== 204 || !revision || !uuid.test(revision))
    throw new PanelSetupApiError("The server returned an invalid save result.", response.status);
  return { revision };
}

export async function replayPendingDelete(entry: PendingMutation): Promise<204 | 404 | 412> {
  if (entry.method !== "DELETE" || entry.request !== null || entry.precondition === "*")
    throw new PanelSetupApiError("A pending deletion is required.");
  await storePendingMutation(entry);
  const response = await request({
    method: "DELETE",
    headers: { "Idempotency-Key": entry.operationId, "If-Match": entry.precondition },
  }, `${collectionEndpoint}/${entry.panelId}`);
  if (response.status === 204 || response.status === 404 || response.status === 412) return response.status;
  if (!response.ok) {
    await checkResponse(response);
    throw new PanelSetupApiError("The panel deletion failed.", response.status);
  }
  throw new PanelSetupApiError("The server returned an invalid deletion result.", response.status);
}

export async function deletePanelSetup(
  id: string, operationId: string, revision: string, snapshot?: PanelSetup, baseline?: PanelSetup,
): Promise<204 | 404 | 412> {
  if (!uuid.test(id) || !uuid.test(operationId) || !uuid.test(revision))
    throw new PanelSetupApiError("A valid panel ID, operation ID and revision are required.");
  const entry: PendingMutation = {
    operationId, panelId: id, method: "DELETE", precondition: `"${revision}"`, request: null,
  };
  if (snapshot) entry.localSnapshot = serializePanelMetadata(snapshot);
  if (baseline) entry.localBaseline = serializePanelMetadata(baseline);
  return replayPendingDelete(entry);
}

export function serializePanelMetadata(setup: PanelSetup): Record<string, unknown> {
  if (setup.source.fileName === null && setup.source.handleId !== null) {
    throw new PanelSetupApiError("A filename is required for a stored source handle.");
  }
  const metadata = {
    title: setup.title, x: setup.xPx, y: setup.yPx,
    width: setup.widthPx, height: setup.heightPx,
    horizontalDataField: setup.horizontalDataField,
    verticalDataField: setup.verticalDataField,
    source: setup.source.fileName === null ? null : {
      fileName: setup.source.fileName, handleId: setup.source.handleId,
    },
  };
  parsePanelMetadata(metadata);
  return metadata;
}

export async function savePanelSetup(
  id: string, setup: PanelSetup, operation: { operationId: string; revision: string | null },
): Promise<{ revision: string }> {
  const metadata = serializePanelMetadata(setup);
  if (!uuid.test(id) || !uuid.test(operation.operationId) ||
      (operation.revision !== null && !uuid.test(operation.revision)))
    throw new PanelSetupApiError("A valid panel ID, operation ID and revision are required.");
  const precondition = operation.revision === null ? "*" : `"${operation.revision}"`;
  return replayPendingSave({
    operationId: operation.operationId, panelId: id, method: "PUT", precondition, request: metadata,
  });
}
