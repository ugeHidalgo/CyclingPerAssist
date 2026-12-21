import { expect, test } from "@playwright/test";

test("delete confirmation cancels or removes only its panel without dragging", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: { initialized: true, panels: [] } }));
  await page.goto("/");
  for (let i = 0; i < 2; i++) {
    await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
    await page.getByRole("menuitem", { name: "Add", exact: true }).click();
  }
  const second = page.getByRole("region", { name: "Data Panel" }).nth(1);
  const before = await second.boundingBox();
  await second.getByRole("button", { name: "Delete Panel 2" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Panel 2" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await second.boundingBox()).toEqual(before);
  await second.getByRole("button", { name: "Delete Panel 2" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("region", { name: "Data Panel" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Delete Panel 1" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Data Panel", exact: true })).toBeFocused();
});

test("the deletion modal blocks interaction above many reordered overlapping panels", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: { initialized: true, panels: [] } }));
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/");
  for (let i = 0; i < 12; i++) {
    await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
    await page.getByRole("menuitem", { name: "Add", exact: true }).click();
    if (i === 0) {
      const box = await page.getByRole("region", { name: "Data Panel" }).first().boundingBox();
      if (!box) throw new Error("Missing panel bounds");
      await page.mouse.move(box.x + 15, box.y + 10);
      await page.mouse.down();
      await page.mouse.move(60, 60, { steps: 4 });
      await page.mouse.up();
    }
  }
  for (const action of ["Send Back", "Bring Front"]) {
    await page.getByRole("menuitem", { name: "Data Panel", exact: true }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  }
  const target = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("button", { name: "Delete Panel 12" }) });
  const before = await target.boundingBox();
  if (!before) throw new Error("Missing panel bounds");
  await target.getByRole("button", { name: "Delete Panel 12" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Panel 12" });
  await expect(dialog).toBeVisible();
  const neighbor = page.getByRole("region", { name: "Data Panel" }).filter({ has: page.getByRole("button", { name: "Delete Panel 1", exact: true }) });
  const neighborBox = await neighbor.boundingBox();
  if (!neighborBox) throw new Error("Missing neighbor bounds");
  const point = { x: neighborBox.x + 5, y: neighborBox.y + 10 };
  expect(await page.locator(".panel-list-backdrop").evaluate((element, p) =>
    document.elementFromPoint(p.x, p.y) === element, point)).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(dialog).toBeVisible();
  expect(await neighbor.boundingBox()).toEqual(neighborBox);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await target.boundingBox()).toEqual(before);
  await target.getByRole("button", { name: "Delete Panel 12" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("region", { name: "Data Panel" })).toHaveCount(11);
  await expect(page.getByRole("button", { name: "Delete Panel 11" })).toBeVisible();
});
