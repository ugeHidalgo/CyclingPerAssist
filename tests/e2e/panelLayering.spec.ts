import { expect, test, type Page } from "@playwright/test";

const base = {
  ownerId: "default", revision: "3025f311-04d9-4c5d-b58b-5daa1f82a074",
  x: 200, y: 150, width: 300, height: 200,
  horizontalDataField: null, verticalDataField: null, source: null,
};

async function action(page: Page, name: string) {
  await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {
    initialized: true,
    panels: Array.from({ length: 12 }, (_, index) => ({
      ...base, id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      title: `Title ${index + 1}`,
      x: 200 + index * 10,
    })),
  } }));
  await page.setViewportSize({ width: 1000, height: 700 });
});

test("direct selection, explicit layering, modal stacking and contrast", async ({ page }) => {
  await page.goto("/");
  const first = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("heading", { name: "Title 1", exact: true }) });
  const last = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("heading", { name: "Title 12", exact: true }) });
  const firstBox = await first.boundingBox();
  const lastBox = await last.boundingBox();
  if (!firstBox || !lastBox) throw new Error("Missing panel bounds");
  await page.mouse.click(firstBox.x + 5, firstBox.y + 12);
  await expect(first.locator(".data-panel__title")).toHaveClass(/--selected/);
  expect(await last.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.right - 10, rect.top + 10)?.closest(".data-panel") === element;
  })).toBe(true);

  const contrast = await page.evaluate(() => {
    const selected = document.querySelector<HTMLElement>(".data-panel__title--selected")!;
    const other = document.querySelector<HTMLElement>(".data-panel__title:not(.data-panel__title--selected)")!;
    function rgb(value: string) { return value.match(/\d+/g)!.slice(0, 3).map(Number); }
    function luminance(value: number[]) {
      const linear = value.map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }
    function ratio(a: string, b: string) {
      const values = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => y - x);
      return (values[0] + 0.05) / (values[1] + 0.05);
    }
    const selectedStyle = getComputedStyle(selected);
    return {
      text: ratio(selectedStyle.color, selectedStyle.backgroundColor),
      backgrounds: ratio(selectedStyle.backgroundColor, getComputedStyle(other).backgroundColor),
    };
  });
  expect(contrast.text).toBeGreaterThanOrEqual(4.5);
  expect(contrast.backgrounds).toBeGreaterThanOrEqual(3);

  await action(page, "Bring Front");
  expect(await first.boundingBox()).toEqual(firstBox);
  expect(await first.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.left + 120, rect.top + 10)?.closest(".data-panel") === element;
  })).toBe(true);
  await action(page, "Send Back");
  expect(await last.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.left + 20, rect.top + 10)?.closest(".data-panel") === element;
  })).toBe(true);
  await action(page, "Data Panels");
  const dialog = page.getByRole("dialog", { name: "Data Panels" });
  await expect(dialog).toBeVisible();
  expect(await page.locator(".panel-list-backdrop").evaluate((element, point) =>
    document.elementFromPoint(point.x, point.y) === element,
  { x: firstBox.x + 5, y: firstBox.y + 12 })).toBe(true);
  await page.mouse.click(firstBox.x + 5, firstBox.y + 12);
  await expect(dialog).toBeVisible();
  await expect(first.locator(".data-panel__title")).toHaveClass(/--selected/);
  await dialog.getByRole("button", { name: /Panel 2.*Title 2/ }).click();
  await expect(dialog).toHaveCount(0);
  const second = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("heading", { name: "Title 2", exact: true }) });
  await expect(second.locator(".data-panel__title")).toHaveClass(/--selected/);
  expect(await second.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.left + 120, rect.top + 10)?.closest(".data-panel") === element;
  })).toBe(true);
  expect(await first.boundingBox()).toEqual(firstBox);
  expect(await last.boundingBox()).toEqual(lastBox);
});

test("the list remains operable above many newly added and reordered panels", async ({ page }) => {
  await page.unrouteAll();
  await page.route("**/api/**", (route) => route.fulfill({ json: { initialized: true, panels: [] } }));
  await page.goto("/");
  await action(page, "Add");
  const first = page.getByRole("region", { name: "Data Panel" }).first();
  await first.getByRole("button", { name: "Options" }).click();
  await first.getByRole("menuitem", { name: "Edit title" }).click();
  await first.getByRole("textbox", { name: "Data panel title" }).fill("Moved");
  await page.keyboard.press("Enter");
  const initial = await first.boundingBox();
  if (!initial) throw new Error("Missing panel bounds");
  await page.mouse.move(initial.x + 15, initial.y + 10);
  await page.mouse.down();
  await page.mouse.move(60, 60, { steps: 4 });
  await page.mouse.up();
  const moved = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("heading", { name: "Moved" }) });
  const movedBox = await moved.boundingBox();
  if (!movedBox) throw new Error("Missing moved panel");
  for (let index = 0; index < 11; index++) await action(page, "Add");
  await action(page, "Send Back");
  await action(page, "Data Panels");
  const dialog = page.getByRole("dialog", { name: "Data Panels" });
  await expect(dialog.getByRole("button", { name: /Panel 12/ })).toBeVisible();
  expect(await page.locator(".panel-list-backdrop").evaluate((element, point) =>
    document.elementFromPoint(point.x, point.y) === element,
  { x: movedBox.x + 10, y: movedBox.y + 10 })).toBe(true);
  await page.mouse.click(movedBox.x + 10, movedBox.y + 10);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /Panel 1.*Moved/ }).click();
  await expect(moved.locator(".data-panel__title")).toHaveClass(/--selected/);
  expect(await moved.boundingBox()).toEqual(movedBox);
});
