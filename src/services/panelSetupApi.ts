import type { PanelSetup, SavedPanelSetup } from "../domain/panelSetup.ts";
import { HORIZONTAL_AXIS_FIELDS, VERTICAL_AXIS_FIELDS } from "../domain/axisFields.ts";

const endpoint = "/api/v1/panel-setup";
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

function parseMetadata(value: unknown): PanelSetup {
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
    ...parseMetadata({
      title: value.title, x: value.x, y: value.y, width: value.width, height: value.height,
      horizontalDataField: value.horizontalDataField, verticalDataField: value.verticalDataField,
      source: value.source,
    }),
    id: value.id, ownerId: "default",
  };
}

async function request(init?: RequestInit): Promise<Response> {
  try {
    return await fetch(endpoint, init);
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

export async function getPanelSetup(): Promise<SavedPanelSetup | null> {
  const response = await request();
  if (response.status === 404) return null;
  return parseSetup(await checkResponse(response));
}

export async function savePanelSetup(setup: PanelSetup): Promise<SavedPanelSetup> {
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
  parseMetadata(metadata);
  const response = await request({
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(metadata),
  });
  return parseSetup(await checkResponse(response));
}
