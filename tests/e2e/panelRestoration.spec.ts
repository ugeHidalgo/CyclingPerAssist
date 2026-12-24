import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

type Panel = {
  id: string; ownerId: string; revision: string; title: string;
  x: number; y: number; width: number; height: number;
  horizontalDataField: string | null; verticalDataField: string | null;
  source: { fileName: string; handleId: string | null } | null;
};

const legacy: Panel = {
  id: "00000000-0000-4000-8000-000000000001",
  ownerId: "default", revision: "3025f311-04d9-4c5d-b58b-5daa1f82a074",
  title: "Legacy ride", x: 20, y: 30, width: 400, height: 240,
  horizontalDataField: null, verticalDataField: null, source: null,
};

async function mockWorkspace(context: BrowserContext, initial: Panel[] = [], initialized = false) {
  let panels = initial;
  const receipts = new Map<string, { status: number; revision?: string }>();
  await context.route("**/api/v1/panel-setups**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { initialized, panels } });
    const key = request.headers()["idempotency-key"];
    const receipt = receipts.get(key);
    if (receipt) return route.fulfill({
      status: receipt.status, headers: receipt.revision ? { "Panel-Revision": receipt.revision } : undefined,
      ...(receipt.status === 412 ? { json: { title: "Conflict" } } : {}),
    });
    const id = new URL(request.url()).pathname.split("/").pop();
    const existing = panels.find((panel) => panel.id === id);
    if (request.method() === "PUT") {
      if (existing ? request.headers()["if-match"] !== `"${existing.revision}"`
        : request.headers()["if-none-match"] !== "*") {
        receipts.set(key, { status: 412 });
        return route.fulfill({ status: 412, json: { title: "Conflict" } });
      }
      const revision = crypto.randomUUID();
      const panel: Panel = { ...request.postDataJSON(), id, ownerId: "default", revision };
      panels = [...panels.filter((item) => item.id !== id), panel];
      initialized = true;
      receipts.set(key, { status: 204, revision });
      return route.fulfill({ status: 204, headers: { "Panel-Revision": revision } });
    }
    if (request.method() === "DELETE") {
      if (!existing) return route.fulfill({ status: 404 });
      if (request.headers()["if-match"] !== `"${existing.revision}"`) return route.fulfill({ status: 412 });
      panels = panels.filter((item) => item.id !== id);
      initialized = true;
      receipts.set(key, { status: 204 });
      return route.fulfill({ status: 204 });
    }
    return route.abort();
  });
}

function titledPanel(page: Page, title: string): Locator {
  return page.getByRole("region", { name: "Data Panel" })
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function rename(panel: Locator, title: string) {
  await panel.getByRole("button", { name: "Options" }).click();
  await panel.getByRole("menuitem", { name: "Edit title" }).click();
  await panel.getByRole("textbox", { name: "Data panel title" }).fill(title);
  await panel.getByRole("textbox", { name: "Data panel title" }).press("Enter");
}

async function save(page: Page, panel: Locator) {
  await panel.getByRole("button", { name: "Options" }).click();
  await panel.getByRole("menuitem", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Save panel setup" }).getByRole("button", { name: "Confirm save" }).click();
}

test("saves two panels independently, restores them and preserves an intentionally empty workspace", async ({ page, context }) => {
  await mockWorkspace(context);
  await page.goto("/");
  const first = page.getByRole("region", { name: "Data Panel" });
  await rename(first, "First saved");
  await save(page, titledPanel(page, "First saved"));
  await expect(page.getByRole("dialog", { name: "Save panel setup" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add", exact: true }).click();
  const second = page.getByRole("region", { name: "Data Panel" }).nth(1);
  await rename(second, "Second saved");
  await save(page, titledPanel(page, "Second saved"));
  await expect(page.getByRole("dialog", { name: "Save panel setup" })).toHaveCount(0);
  await page.reload();
  await expect(titledPanel(page, "First saved")).toBeVisible();
  await expect(titledPanel(page, "Second saved")).toBeVisible();
  for (const title of ["First saved", "Second saved"]) {
    await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
    await page.getByRole("menuitem", { name: "Data Panels", exact: true }).click();
    await page.getByRole("dialog", { name: "Data Panels" }).getByRole("button", { name: title }).click();
    const panel = titledPanel(page, title);
    await panel.getByRole("button", { name: /^Delete Panel / }).click();
    await page.getByRole("dialog", { name: /^Delete Panel / }).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(titledPanel(page, title)).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole("region", { name: "Data Panel" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add", exact: true }).click();
  await expect(page.getByRole("region", { name: "Data Panel" })).toHaveCount(1);
});

test("restores migrated legacy metadata without selecting a panel", async ({ page, context }) => {
  await mockWorkspace(context, [legacy], true);
  await page.goto("/");
  const panel = titledPanel(page, "Legacy ride");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("width", "400px");
  await expect(panel.locator(".data-panel__title")).not.toHaveClass(/--selected/);
  await page.reload();
  await expect(titledPanel(page, "Legacy ride")).toBeVisible();
});

test("two instances resolve stale saves and use the latest revision for a new save", async ({ page, context }) => {
  await mockWorkspace(context, [legacy], true);
  const other = await context.newPage();
  await page.goto("/");
  await other.goto("/");
  await rename(page.getByRole("region", { name: "Data Panel" }), "First client");
  await save(page, titledPanel(page, "First client"));
  await expect(page.getByRole("dialog", { name: "Save panel setup" })).toHaveCount(0);
  await rename(other.getByRole("region", { name: "Data Panel" }), "Second client");
  await save(other, titledPanel(other, "Second client"));
  const conflict = other.getByRole("dialog", { name: "Panel conflict" });
  await conflict.getByRole("button", { name: "Keep local changes" }).click();
  await expect(titledPanel(other, "Second client")).toBeVisible();
  await save(other, titledPanel(other, "Second client"));
  await expect(other.getByRole("dialog", { name: "Save panel setup" })).toHaveCount(0);
  await other.reload();
  await expect(titledPanel(other, "Second client")).toBeVisible();
  await other.close();
});

test("keeps both panels editable while a save is in flight", async ({ page, context }) => {
  const second = { ...legacy, id: "00000000-0000-4000-8000-000000000002", title: "Other", x: 500 };
  await mockWorkspace(context, [legacy, second], true);
  let release!: () => void;
  let started!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const sent = new Promise<void>((resolve) => { started = resolve; });
  await page.route("**/api/v1/panel-setups/*", async (route) => {
    if (route.request().method() === "PUT") {
      started();
      await pending;
    }
    await route.fallback();
  });
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto("/");
  await save(page, titledPanel(page, "Legacy ride"));
  await sent;
  await page.getByRole("button", { name: "Delete Panel 1" }).click();
  const blocked = page.getByRole("alertdialog", { name: "Pending operation requires recovery" });
  await expect(blocked).toBeVisible();
  await blocked.getByRole("button", { name: "Dismiss" }).click();
  await rename(page.getByRole("region", { name: "Data Panel" }).nth(1), "Other edited");
  await rename(page.getByRole("region", { name: "Data Panel" }).nth(0), "Edited after save");
  release();
  await expect(page.getByText("Saving Panel 1...")).toHaveCount(0);
  await expect(titledPanel(page, "Edited after save")).toBeVisible();
  await expect(titledPanel(page, "Other edited")).toBeVisible();
});
