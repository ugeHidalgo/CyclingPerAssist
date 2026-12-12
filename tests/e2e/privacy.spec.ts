import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { expect, test, type Page, type Request } from "@playwright/test";

const setupPath = "/api/v1/panel-setups";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const revision = "3025f311-04d9-4c5d-b58b-5daa1f82a074";

test.beforeEach(async ({ page }) => {
  await page.route(`**${setupPath}`, (route) =>
    route.fulfill({ json: { initialized: false, panels: [] } }));
});

function assertMetadata(value: unknown) {
  expect(value).not.toBeNull();
  expect(typeof value).toBe("object");
  const metadata = value as Record<string, unknown>;
  expect(Object.keys(metadata).sort()).toEqual([
    "height", "horizontalDataField", "source", "title", "verticalDataField", "width", "x", "y",
  ]);
  expect(metadata.horizontalDataField === null || typeof metadata.horizontalDataField === "string").toBe(true);
  expect(metadata.verticalDataField === null || typeof metadata.verticalDataField === "string").toBe(true);
  expect(typeof metadata.title).toBe("string");
  expect(String(metadata.title).length).toBeLessThanOrEqual(200);
  for (const field of ["x", "y", "width", "height"]) {
    expect(Number.isInteger(metadata[field])).toBe(true);
    expect(Number(metadata[field])).toBeGreaterThanOrEqual(field === "x" || field === "y" ? 0 : 200);
  }
  if (metadata.source !== null) {
    expect(typeof metadata.source).toBe("object");
    expect(metadata.source).not.toBeNull();
    const source = metadata.source as Record<string, unknown>;
    expect(Object.keys(source).sort()).toEqual(["fileName", "handleId"]);
    expect(typeof source.fileName).toBe("string");
    expect(String(source.fileName).length).toBeGreaterThan(0);
    expect(String(source.fileName)).not.toMatch(/[/\\]|^[a-z]:/i);
    if (source.handleId !== null) expect(source.handleId).toMatch(uuid);
  }
}

function assertPrivateRequests(requests: Request[], origin: string, bytes: Buffer) {
  for (const request of requests) {
    const url = new URL(request.url());
    expect(url.origin).toBe(origin);
    expect(url.search).toBe("");
    const body = request.postDataBuffer();
    if (url.pathname === setupPath || url.pathname.startsWith(`${setupPath}/`)) {
      if (request.method() === "PUT") {
        expect(url.pathname.slice(setupPath.length + 1)).toMatch(uuid);
        expect(request.headers()["content-type"]).toMatch(/^application\/json/);
        assertMetadata(request.postDataJSON());
      } else {
        expect(request.method()).toBe("GET");
        expect(url.pathname).toBe(setupPath);
        expect(body).toBeNull();
      }
    } else {
      expect(url.pathname).not.toMatch(/^\/api\//);
      expect(["GET", "HEAD"]).toContain(request.method());
      expect(body).toBeNull();
    }
    if (body) {
      expect(body.includes(bytes)).toBe(false);
      expect(body.toString()).not.toContain(bytes.toString("base64"));
      expect(body.toString()).not.toMatch(/speedMps|speedKmh|elapsedSeconds|observations|FileSystemFileHandle/);
    }
  }
}

async function inspectStorage(page: Page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    const indexedDb = await Promise.all(databases.map(async ({ name }) => {
      if (!name) throw new Error("An IndexedDB database has no name.");
      const database = await new Promise<IDBDatabase>((resolveDatabase, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolveDatabase(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const stores = await Promise.all(Array.from(database.objectStoreNames).map(async (storeName) => {
          const transaction = database.transaction(storeName, "readonly");
          const store = transaction.objectStore(storeName);
          const keys = await new Promise<IDBValidKey[]>((resolveKeys, reject) => {
            const request = store.getAllKeys();
            request.onsuccess = () => resolveKeys(request.result);
            request.onerror = () => reject(request.error);
          });
          const values = await new Promise<unknown[]>((resolveValues, reject) => {
            const request = store.getAll();
            request.onsuccess = () => resolveValues(request.result);
            request.onerror = () => reject(request.error);
          });
          return {
            name: storeName, keys,
            records: values.map((value) => ({
              isFileHandle: value instanceof FileSystemFileHandle,
              ownKeys: value && typeof value === "object" ? Object.keys(value) : [],
            })),
          };
        }));
        return { name, stores };
      } finally {
        database.close();
      }
    }));
    return {
      localStorage: localStorage.length, sessionStorage: sessionStorage.length,
      cacheStorage: (await caches.keys()).length, indexedDb,
    };
  });
}

function assertPrivateLogs(messages: string[], since: string, fileName: string, bytes: Buffer) {
  const backendLogs = execFileSync("docker",
    ["compose", "logs", "--since", since, "--no-color", "frontend"],
    { encoding: "utf8", maxBuffer: 1024 * 1024 });
  const logs = [...messages, backendLogs].join("\n");
  expect(logs).not.toContain(fileName);
  expect(logs).not.toContain(bytes.toString("base64"));
  expect(logs).not.toMatch(/speedMps|speedKmh|elapsedSeconds|private-file-content|\/private\/activities\//);
}

test("the privacy boundary rejects extra data, absolute paths, third-party requests and sensitive logs", async ({ page }) => {
  const since = new Date().toISOString();
  const bytes = await fixture("recorded-zero.fit");
  await page.goto("/");
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.route("https://privacy-probe.invalid/**", (route) => route.fulfill({
    json: {}, headers: { "Access-Control-Allow-Origin": "*" },
  }));
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  const allowed = {
    title: "", x: 0, y: 0, width: 200, height: 200,
    horizontalDataField: null, verticalDataField: null,
    source: { fileName: "private-activity-marker.fit", handleId: "d30a23ec-98fd-4a0a-bd9a-78b327702a70" },
  };
  async function probe(url: string, method: string, body?: string) {
    requests.length = 0;
    await page.evaluate(async ({ url, method, body }) => {
      await fetch(url, { method, body, headers: body ? { "Content-Type": "application/json" } : {} });
    }, { url, method, body });
    expect(requests.length).toBeGreaterThan(0);
    return requests.slice();
  }
  const origin = new URL(page.url()).origin;
  const setupUrl = `${setupPath}/eb31099b-1c01-4739-8414-371166d52a48`;
  const awaitedAllowed = await probe(setupUrl, "PUT", JSON.stringify(allowed));
  expect(() => assertPrivateRequests(awaitedAllowed, origin, bytes)).not.toThrow();
  for (const forbidden of [
    { ...allowed, bytes: bytes.toString("base64") },
    { ...allowed, telemetry: { speedMps: 5.4 } },
    { ...allowed, source: { ...allowed.source, handle: { kind: "file" } } },
    { ...allowed, source: { ...allowed.source, fileName: "/private/activities/ride.fit" } },
    { ...allowed, source: { ...allowed.source, fileName: "C:\\private\\ride.fit" } },
    { ...allowed, source: { ...allowed.source, handleId: "not-an-opaque-uuid" } },
  ]) {
    const observed = await probe(setupUrl, "PUT", JSON.stringify(forbidden));
    expect(() => assertPrivateRequests(observed, origin, bytes)).toThrow();
  }
  for (const url of [
    "https://privacy-probe.invalid/collect",
    "/api/activity-upload",
    `${setupPath}?path=/private/activities/ride.fit`,
  ]) {
    const observed = await probe(url, "GET");
    expect(() => assertPrivateRequests(observed, origin, bytes)).toThrow();
  }
  expect(() => assertPrivateLogs(["Setup loaded"], since, "private-activity-marker.fit", bytes)).not.toThrow();
  expect(() => assertPrivateLogs(["speedMps: 5.4"], since, "private-activity-marker.fit", bytes)).toThrow();
  expect(() => assertPrivateLogs([bytes.toString("base64")], since, "private-activity-marker.fit", bytes)).toThrow();
});

async function fixture(name: string): Promise<Buffer> {
  return readFile(resolve(process.cwd(), "tests/fixtures", name));
}

async function selectFile(
  page: import("@playwright/test").Page,
  name: string,
  buffer: Buffer,
) {
  await page.getByLabel("Activity file").setInputFiles({
    name,
    mimeType: "application/octet-stream",
    buffer,
  });
}

async function applyAxes(page: Page) {
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Axis Values" }).click();
  const dialog = page.getByRole("dialog", { name: "Axis Values" });
  await dialog.getByRole("combobox", { name: "Horiz." }).selectOption("timestamp");
  await dialog.getByRole("combobox", { name: "Vert." }).selectOption("speed");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

async function expectImportError(
  page: import("@playwright/test").Page,
  message: string | RegExp,
) {
  const dialog = page.getByRole("alertdialog", {
    name: "Activity import failed",
  });
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.locator(".import-error")).toHaveText(message);
}

async function dismissImportError(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
}

test("keeps activity data out of network requests, persistent storage, and logs", async ({
  page,
}) => {
  const since = new Date().toISOString();
  const requests: Request[] = [];
  const consoleMessages: string[] = [];
  page.on("request", (request) => requests.push(request));
  page.on("console", (message) => consoleMessages.push(message.text()));
  await page.route(`**${setupPath}`, (route) =>
    route.fulfill({ json: { initialized: false, panels: [] } }));

  await page.goto("/");
  const filename = "private-activity-marker.fit";
  const fixtureBytes = await fixture("recorded-zero.fit");
  await selectFile(page, filename, fixtureBytes);
  await expect(page.getByText(filename, { exact: true })).toBeVisible();
  await applyAxes(page);
  await expect(page.getByRole("figure", { name: `Record timestamp (raw) versus Speed (m/s): ${filename}` })).toBeVisible();
  await expect(page.locator("figure.speed-chart svg")).toBeVisible();

  assertPrivateRequests(requests, new URL(page.url()).origin, fixtureBytes);
  expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(0);
  const storage = await inspectStorage(page);
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDb: [],
    cacheStorage: 0,
  });
  expect(await page.context().cookies()).toHaveLength(0);

  assertPrivateLogs(consoleMessages, since, filename, fixtureBytes);

  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(page.getByText("No file selected")).toBeVisible();
  await expect(
    page.getByRole("figure", { name: `Record timestamp (raw) versus Speed (m/s): ${filename}` }),
  ).toHaveCount(0);
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
});

test("saves only same-origin setup metadata while keeping the native file handle browser-local", async ({ page }) => {
  const since = new Date().toISOString();
  const bytes = await fixture("recorded-zero.fit");
  const fileName = "private-handle-activity-marker.fit";
  const requests: Request[] = [];
  const logs: string[] = [];
  let committed: Record<string, unknown> | null = null;
  page.on("request", (request) => requests.push(request));
  page.on("console", (message) => logs.push(message.text()));
  await page.route(`**${setupPath}**`, async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { initialized: committed !== null, panels: committed ? [committed] : [] } });
    } else {
      assertMetadata(route.request().postDataJSON());
      committed = {
        ...route.request().postDataJSON(),
        id: new URL(route.request().url()).pathname.split("/").at(-1), ownerId: "default", revision,
      };
      await route.fulfill({ status: 204, headers: { "Panel-Revision": revision } });
    }
  });
  await page.goto("/");
  await page.evaluate(async ({ fileName, base64 }) => {
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    await writable.write(Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)));
    await writable.close();
    Object.defineProperty(window, "showOpenFilePicker", {
      configurable: true, value: async () => [handle],
    });
  }, { fileName, base64: bytes.toString("base64") });
  try {
    page.on("filechooser", (chooser) => chooser.setFiles({
      name: fileName, mimeType: "application/octet-stream", buffer: bytes,
    }));
    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "Open file picker" }).click();
    await expect(page.getByText(fileName, { exact: true })).toBeVisible();
    await applyAxes(page);
    await expect(page.getByRole("figure", { name: `Record timestamp (raw) versus Speed (m/s): ${fileName}` })).toBeVisible();
    const storage = await inspectStorage(page);
    expect(storage.localStorage).toBe(0);
    expect(storage.sessionStorage).toBe(0);
    expect(storage.cacheStorage).toBe(0);
    expect(storage.indexedDb).toHaveLength(1);
    expect(storage.indexedDb[0].name).toBe("cycling-performance-assistant");
    expect(storage.indexedDb[0].stores).toHaveLength(1);
    const store = storage.indexedDb[0].stores[0];
    expect(store.name).toBe("activity-file-handles");
    expect(store.keys).toHaveLength(1);
    expect(store.keys[0]).toMatch(uuid);
    expect(store.records).toEqual([{ isFileHandle: true, ownKeys: [] }]);
    expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(0);
    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "Save", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: /save/i });
    await expect(dialog).toBeVisible();
    expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(0);
    await dialog.getByRole("button", { name: /^(save\b|confirm\b|yes$)/i }).click();
    await expect.poll(() => requests.filter((request) => request.method() === "PUT").length).toBe(1);
    const write = requests.find((request) => request.method() === "PUT")!;
    expect(write.postDataJSON().source).toEqual({ fileName, handleId: store.keys[0] });
    expect(write.postDataJSON()).toMatchObject({
      horizontalDataField: "timestamp", verticalDataField: "speed",
    });
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("figure", { name: `Record timestamp (raw) versus Speed (m/s): ${fileName}` })).toBeVisible();
    await expect(page.locator(".options-panel__filename")).toHaveText(fileName);
    await page.addInitScript(() => {
      let permissionRequests = 0;
      Object.defineProperty(window, "permissionRequestCount", { get: () => permissionRequests });
      Object.defineProperty(FileSystemFileHandle.prototype, "queryPermission", {
        configurable: true, value: async () => "prompt",
      });
      Object.defineProperty(FileSystemFileHandle.prototype, "requestPermission", {
        configurable: true, value: async () => {
          permissionRequests++;
          if (!navigator.userActivation.isActive) throw new DOMException("A click is required", "SecurityError");
          return "granted";
        },
      });
    });
    await page.reload();
    await expect(page.getByRole("button", { name: "Reload activity" })).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "permissionRequestCount"))).toBe(0);
    await expect(page.locator("figure.speed-chart")).toHaveCount(0);
    await page.getByRole("button", { name: "Reload activity" }).click();
    await expect(page.getByRole("figure", { name: `Record timestamp (raw) versus Speed (m/s): ${fileName}` })).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "permissionRequestCount"))).toBe(1);
    expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(1);
    assertPrivateRequests(requests, new URL(page.url()).origin, bytes);
    assertPrivateLogs(logs, since, fileName, bytes);
    expect(await page.context().cookies()).toHaveLength(0);
  } finally {
    await page.evaluate(async (name) => {
      const directory = await navigator.storage.getDirectory();
      await directory.removeEntry(name);
    }, fileName);
  }
});

test("keeps the saved title visible after reload when the local source is unavailable", async ({ page }) => {
  const writes: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT") writes.push(request);
  });
  await page.route(`**${setupPath}`, (route) => route.fulfill({ json: { initialized: true, panels: [{
    id: "eb31099b-1c01-4739-8414-371166d52a48", ownerId: "default", revision,
    title: "Saved panel title", x: 0, y: 0, width: 500, height: 260,
    horizontalDataField: null, verticalDataField: null,
    source: { fileName: "unavailable-activity.fit", handleId: "d30a23ec-98fd-4a0a-bd9a-78b327702a70" },
  }] } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Saved panel title" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Activity warnings" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Saved panel title" })).toBeVisible();
  await expect(page.locator(".options-panel__filename")).toHaveText("unavailable-activity.fit");
  await expect(page.getByRole("button", { name: "Activity warnings" })).toBeVisible();
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
  expect(writes).toHaveLength(0);
});

test("reports recoverable read failures without losing a prior activity", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalArrayBuffer = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function (this: File) {
      if (this.name === "read-failure.fit") {
        return Promise.reject(
          new DOMException("Simulated recoverable read failure", "NotReadableError"),
        );
      }

      return originalArrayBuffer.call(this);
    };
  });
  await page.goto("/");

  await selectFile(
    page,
    "read-failure.fit",
    await fixture("valid-activity.fit"),
  );
  await expectImportError(page,
    "The selected file could not be read. Please try again.",
  );
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
  await dismissImportError(page);

  await selectFile(
    page,
    "previous-activity.fit",
    await fixture("valid-activity.fit"),
  );
  await expect(page.getByText("previous-activity.fit", { exact: true })).toBeVisible();
  await applyAxes(page);
  await expect(
    page.getByRole("figure", { name: "Record timestamp (raw) versus Speed (m/s): previous-activity.fit" }),
  ).toBeVisible();

  await selectFile(
    page,
    "read-failure.fit",
    await fixture("valid-activity.fit"),
  );
  await expectImportError(page,
    "The selected file could not be read. Please try again.",
  );
  await expect(
    page.locator("figure.speed-chart"),
  ).toHaveAttribute("aria-label", "Record timestamp (raw) versus Speed (m/s): previous-activity.fit");
  await expect(page.locator("figure.speed-chart svg")).toBeVisible();
  await dismissImportError(page);
});
