import { expect, test, type Locator, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const request = route.request();
    if (request.method() === "GET" && new URL(request.url()).pathname === "/api/v1/panel-setups") {
      return route.fulfill({ json: { initialized: true, panels: [] } });
    }
    return route.abort();
  });
  await page.setViewportSize({ width: 900, height: 700 });
});

async function addPanel(page: Page) {
  await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add", exact: true }).click();
}

async function box(panel: Locator) {
  const bounds = await panel.boundingBox();
  if (!bounds) throw new Error("Missing panel bounds");
  return bounds;
}

async function drag(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test("adds centered, empty panels with the newest visibly in front", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("menubar", { name: "Area Data Title" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Cycling Performance", "Data Panel", "View"]);
  await addPanel(page);
  const panels = page.getByRole("region", { name: "Data Panel" });
  await expect(panels).toHaveCount(1);
  const first = panels.nth(0);
  const firstBounds = await box(first);
  expect(firstBounds).toEqual({ x: 300, y: 250, width: 300, height: 200 });
  await expect(first.getByText("No file selected")).toBeVisible();
  await expect(first.getByRole("heading")).toHaveCount(0);
  await expect(first.getByRole("figure")).toHaveCount(0);

  await addPanel(page);
  await expect(panels).toHaveCount(2);
  const second = panels.nth(1);
  expect(await box(first)).toEqual(firstBounds);
  expect(await box(second)).toEqual(firstBounds);
  await expect(second.getByText("No file selected")).toBeVisible();
  await expect(second.getByRole("heading")).toHaveCount(0);
  await expect(second.getByRole("figure")).toHaveCount(0);
  expect(await second.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return document.elementFromPoint(bounds.left + 20, bounds.top + 10)?.closest(".data-panel") === element;
  })).toBe(true);
});

test("moves and resizes two overlapping panels without altering their neighbor", async ({ page }) => {
  await page.goto("/");
  await addPanel(page);
  await addPanel(page);
  const panels = page.getByRole("region", { name: "Data Panel" });
  await expect(panels).toHaveCount(2);
  const first = panels.nth(0);
  const second = panels.nth(1);
  const originalFirst = await box(first);
  const originalSecond = await box(second);

  await drag(page, originalSecond.x + 20, originalSecond.y + 10, 120, 80);
  const movedSecond = await box(second);
  expect(movedSecond).toEqual({ ...originalSecond, x: originalSecond.x + 120, y: originalSecond.y + 80 });
  expect(await box(first)).toEqual(originalFirst);

  await drag(page, originalFirst.x + 20, originalFirst.y + 10, -100, -80);
  const movedFirst = await box(first);
  expect(movedFirst).toEqual({ ...originalFirst, x: originalFirst.x - 100, y: originalFirst.y - 80 });
  expect(await box(second)).toEqual(movedSecond);
  expect(movedFirst.x + movedFirst.width).toBeGreaterThan(movedSecond.x);
  expect(movedFirst.y + movedFirst.height).toBeGreaterThan(movedSecond.y);

  await drag(page, movedFirst.x + 1, movedFirst.y + 1, -40, -30);
  const resizedFirst = await box(first);
  expect(resizedFirst).toEqual({
    x: movedFirst.x - 40, y: movedFirst.y - 30,
    width: movedFirst.width + 40, height: movedFirst.height + 30,
  });
  expect(await box(second)).toEqual(movedSecond);

  await drag(page, movedSecond.x + movedSecond.width - 1, movedSecond.y + movedSecond.height - 1, 40, 50);
  expect(await box(second)).toEqual({
    ...movedSecond, width: movedSecond.width + 40, height: movedSecond.height + 50,
  });
  expect(await box(first)).toEqual(resizedFirst);
});
