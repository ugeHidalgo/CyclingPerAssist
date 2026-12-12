import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/panel-setups", (route) =>
    route.fulfill({ json: { initialized: false, panels: [] } }));
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { configurable: true, value: undefined });
  });
});

test("supports native cancel and confirm when closing with unsaved panel changes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Edit title" }).click();
  const title = page.getByRole("textbox", { name: "Data panel title" });
  await title.fill("Unsaved title");
  await title.press("Tab");

  const firstPrompt = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const cancelled = await firstPrompt;
  expect(cancelled.type()).toBe("beforeunload");
  await cancelled.dismiss();
  expect(page.isClosed()).toBe(false);
  await expect(page.getByText("Unsaved title", { exact: true })).toBeVisible();

  const secondPrompt = page.waitForEvent("dialog");
  const closed = page.waitForEvent("close");
  await page.close({ runBeforeUnload: true });
  const confirmed = await secondPrompt;
  expect(confirmed.type()).toBe("beforeunload");
  await confirmed.accept();
  await closed;
  expect(page.isClosed()).toBe(true);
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

async function applyAxes(
  page: import("@playwright/test").Page,
  horizontal = "timestamp",
  vertical = "speed",
) {
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Axis Values" }).click();
  const dialog = page.getByRole("dialog", { name: "Axis Values" });
  await dialog.getByRole("combobox", { name: "Horiz." }).selectOption(horizontal);
  await dialog.getByRole("combobox", { name: "Vert." }).selectOption(vertical);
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

async function drag(
  page: import("@playwright/test").Page,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test("applies axis values with the mouse without dragging or resizing the panel", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await selectFile(page, "recorded-zero.fit", await fixture("recorded-zero.fit"));
  await expect(page.getByText("recorded-zero.fit", { exact: true })).toBeVisible();
  const panel = page.getByRole("region", { name: "Data Panel" });
  const initialBounds = await panel.boundingBox();
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Axis Values" }).click();
  const dialog = page.getByRole("dialog", { name: "Axis Values" });
  await dialog.getByRole("combobox", { name: "Horiz." }).selectOption("timestamp");
  await dialog.getByRole("combobox", { name: "Vert." }).selectOption("speed");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Speed / Record timestamp (raw)" })).toBeVisible();
  await expect(page.getByRole("figure", {
    name: "Record timestamp (raw) versus Speed (m/s): recorded-zero.fit",
  })).toBeVisible();
  expect(await panel.boundingBox()).toEqual(initialBounds);

  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Axis Values" }).click();
  await dialog.getByRole("button", { name: "X" }).click();
  await expect(dialog).toBeHidden();
  expect(await panel.boundingBox()).toEqual(initialBounds);

  const chart = page.getByRole("figure", {
    name: "Record timestamp (raw) versus Speed (m/s): recorded-zero.fit",
  }).locator("svg");
  const chartBounds = await chart.boundingBox();
  if (!initialBounds || !chartBounds) throw new Error("Missing panel or chart");
  await drag(page, initialBounds.x + initialBounds.width - 2, initialBounds.y + initialBounds.height - 2, -30, 30);
  await expect.poll(async () => (await chart.boundingBox())?.width).toBeLessThan(chartBounds.width);
  await expect.poll(async () => (await chart.boundingBox())?.height).toBeGreaterThan(chartBounds.height);
});

test("warns about an unavailable axis after replacement and recovers with a usable pair", async ({ page }) => {
  await page.goto("/");
  await selectFile(page, "recorded-zero.fit", await fixture("recorded-zero.fit"));
  await expect(page.getByText("recorded-zero.fit", { exact: true })).toBeVisible();
  await applyAxes(page);
  await expect(page.getByRole("figure")).toBeVisible();
  await selectFile(page, "no-speed.fit", await fixture("no-speed.fit"));
  await expect(page.getByText("no-speed.fit", { exact: true })).toBeVisible();
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Activity warnings" }))
    .toHaveAccessibleDescription(/no usable data for speed/i);
  await applyAxes(page, "timestamp", "timestamp");
  await expect(page.getByRole("figure", {
    name: "Record timestamp (raw) versus Record timestamp (raw): no-speed.fit",
  })).toBeVisible();
  const warning = page.getByRole("button", { name: "Activity warnings" });
  await expect(warning).toHaveAccessibleDescription(/speed is missing/i);
  await expect(warning).not.toHaveAccessibleDescription(/no usable data for speed/i);
});

test("selects and saves both axes using the keyboard", async ({ page }) => {
  await page.goto("/");
  await selectFile(page, "recorded-zero.fit", await fixture("recorded-zero.fit"));
  await expect(page.getByText("recorded-zero.fit", { exact: true })).toBeVisible();
  const options = page.getByRole("button", { name: "Options" });
  await options.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Axis Values" });
  await expect(dialog.getByRole("button", { name: "X" })).toBeFocused();
  await page.keyboard.press("Tab");
  const horizontal = dialog.getByRole("combobox", { name: "Horiz." });
  await expect(horizontal).toBeFocused();
  await page.keyboard.press("r");
  await expect(horizontal).toHaveValue("timestamp");
  await page.keyboard.press("Tab");
  const vertical = dialog.getByRole("combobox", { name: "Vert." });
  await expect(vertical).toBeFocused();
  await page.keyboard.press("r");
  await expect(vertical).toHaveValue("timestamp");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("figure", {
    name: "Record timestamp (raw) versus Record timestamp (raw): recorded-zero.fit",
  })).toBeVisible();
  await expect(options).toBeFocused();
});

test("fills the viewport below the 30-pixel workspace menu and toggles a 50-pixel dot grid", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await expect(page.locator(".data-area")).toHaveCSS("background-image", "none");
  const menu = page.getByRole("menubar", { name: "Area Data Title" });
  await expect(page.getByRole("heading", { name: "Cycling Performance Assistant", exact: true })).toHaveCount(0);
  await expect(menu).toHaveCSS("height", "30px");
  await expect(menu).toHaveCSS("border-bottom-width", "2px");
  for (const edge of ["top", "left", "right"]) {
    await expect(menu).toHaveCSS(`border-${edge}-width`, "0px");
  }
  for (const [width, height] of [[900, 700], [600, 450]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".data-area")).toHaveCSS("margin", "2px");
    await expect.poll(() => page.locator(".data-area").boundingBox()).toEqual({
      x: 2, y: 32, width: width - 4, height: height - 34,
    });
  }
  const panelBefore = await page.getByRole("region", { name: "Data Panel" }).boundingBox();
  for (const [name, item] of [
    ["Cycling Performance", "About Cycling Performance Assistant"],
    ["View", "Data Area Grid"],
  ]) {
    await page.getByRole("menuitem", { name, exact: true }).click();
    const dropdown = page.getByRole("menu");
    const role = name === "View" ? "menuitemcheckbox" : "menuitem";
    await expect(dropdown.getByRole(role)).toHaveCount(1);
    if (name === "View") {
      await expect(dropdown.getByRole(role)).toHaveAttribute("aria-checked", "false");
    }
    await expect(dropdown).toHaveCSS("border-radius", "5.6px");
    await dropdown.getByRole(role, { name: item }).click();
    if (name === "Cycling Performance") {
      const dialog = page.getByRole("dialog", { name: "Cycling Performance Assistant" });
      await expect(dialog).toHaveAttribute("aria-modal", "true");
      await expect(dialog.getByText(/Explore your cycling activities from local FIT files/)).toBeVisible();
      await expect(dialog.getByText("Created by Eugenio Hidalgo")).toBeVisible();
      await expect(dialog.getByText("ugeHidalgo@gmail.com")).toBeVisible();
      await expect(page.locator(".activity-screen__content")).toHaveAttribute("inert", "");
      const close = dialog.getByRole("button", { name: "Close" });
      await expect(close).toHaveText("");
      await expect(close.locator("svg")).toBeVisible();
      const dialogBox = await dialog.boundingBox();
      const closeBox = await close.boundingBox();
      if (!dialogBox || !closeBox) throw new Error("Missing About dialog or close icon");
      expect(closeBox.y - dialogBox.y).toBeLessThanOrEqual(10);
      expect(dialogBox.x + dialogBox.width - closeBox.x - closeBox.width).toBeLessThanOrEqual(10);
      await expect(close).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await close.click();
      await expect(page.getByRole("menuitem", { name, exact: true })).toBeFocused();
      await expect(page.locator(".activity-screen__content")).not.toHaveAttribute("inert", "");
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.getByRole("region", { name: "Data Panel" }).boundingBox()).toEqual(panelBefore);
  }
  const area = page.locator(".data-area");
  await expect(area).toHaveCSS("background-size", "50px 50px");
  await expect(area).toHaveCSS("background-image", /radial-gradient/);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect(area).toHaveCSS("background-size", "50px 50px");
  await page.getByRole("menuitem", { name: "View", exact: true }).click();
  const gridItem = page.getByRole("menuitemcheckbox", { name: "Data Area Grid" });
  await expect(gridItem).toHaveAttribute("aria-checked", "true");
  await expect(gridItem.locator("svg")).toBeVisible();
  await gridItem.click();
  await expect(area).toHaveCSS("background-image", "none");
  await page.getByRole("menuitem", { name: "View", exact: true }).click();
  await expect(gridItem).toHaveAttribute("aria-checked", "false");
  await expect(gridItem.locator("svg")).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("menuitem", { name: "View", exact: true }).click();
  await gridItem.click();
  await page.reload();
  await expect(area).toHaveCSS("background-image", "none");
});

test("shows the compact panel layout and accessible icon-only options button", async ({
  page,
}) => {
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Data Panel" });
  const title = page.locator(".data-panel__title");
  const options = page.getByRole("region", { name: "Panel options" });
  const button = page.getByRole("button", { name: "Options" });

  await expect(title).toHaveCSS("height", "25px");
  await expect(options).toHaveCSS("height", "40px");
  await expect(title).toHaveCSS("background-color", "rgb(243, 243, 243)");
  await expect(options).toHaveCSS("background-color", "rgb(243, 243, 243)");
  await expect(title).toHaveCSS("color", "rgb(31, 31, 31)");
  await expect(options).toHaveCSS("color", "rgb(31, 31, 31)");
  await expect(panel).toHaveCSS("margin", "0px");
  await expect(panel).toHaveCSS("gap", "0px");
  expect(
    parseFloat(await panel.evaluate((element) => getComputedStyle(element).borderRadius)),
  ).toBeGreaterThan(0);
  await expect(button).toHaveText("");
  await expect(button.locator("svg[aria-hidden='true']")).toHaveCount(1);
  const optionsBox = await options.boundingBox();
  const iconBox = await button.locator("svg").boundingBox();
  if (!optionsBox || !iconBox) throw new Error("Missing options panel or icon");
  expect(iconBox.x - optionsBox.x).toBeLessThan(12);
  await expect(button).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-color", "rgb(0, 90, 158)");
  await button.hover();
  await expect(button).toHaveCSS("border-top-color", "rgb(79, 79, 79)");

  await button.click();
  await page.getByRole("menuitem", { name: "Edit title" }).click();
  await expect(title).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const input = page.getByRole("textbox", { name: "Data panel title" });
  await input.fill("Panel title");
  await input.press("Enter");
  await expect(page.getByRole("heading", { name: "Panel title" })).toBeVisible();
});

test("moves a configured panel within the Data Area without interrupting title editing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await selectFile(page, "recorded-zero.fit", await fixture("recorded-zero.fit"));
  await expect(page.getByText("recorded-zero.fit", { exact: true })).toBeVisible();
  await applyAxes(page);
  const panel = page.getByRole("region", { name: "Data Panel" });
  const original = await panel.boundingBox();
  if (!original) throw new Error("Missing panel");
  await drag(page, original.x + original.width - 1, original.y + original.height / 2, -100, 0);
  await drag(page, original.x + 100, original.y + 25, 50, 60);
  const moved = await panel.boundingBox();
  expect(moved?.x).toBeCloseTo(original.x + 50, 0);
  expect(moved?.y).toBeCloseTo(original.y + 60, 0);

  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Edit title" }).click();
  const input = page.getByRole("textbox", { name: "Data panel title" });
  await input.fill("Test title");
  const inputBox = await input.boundingBox();
  if (!inputBox) throw new Error("Missing title editor");
  await drag(page, inputBox.x + 30, inputBox.y + 10, 0, 30);
  if (!moved) throw new Error("Missing moved panel");
  expect((await panel.boundingBox())?.y).toBeCloseTo(moved.y, 0);
  await expect(input).toHaveValue("Test title");
});

test("clamps title dragging to the Data Area", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Data Panel" });
  const initial = await panel.boundingBox();
  if (!initial) throw new Error("Missing panel");
  await drag(page, initial.x + initial.width - 1, initial.y + initial.height / 2, -100, 0);
  await drag(page, initial.x + 100, initial.y + 25, 1000, 1000);
  const moved = await panel.boundingBox();
  const area = await page.locator(".data-area").boundingBox();
  if (!moved || !area) throw new Error("Missing panel or Data Area");
  expect(moved.x + moved.width).toBeCloseTo(area.x + area.width, 0);
  expect(moved.y + moved.height).toBeCloseTo(area.y + area.height, 0);
  await drag(page, moved.x + 50, moved.y + 25, -1000, -1000);
  const returned = await panel.boundingBox();
  expect(returned?.x).toBeCloseTo(area.x, 0);
  expect(returned?.y).toBeCloseTo(area.y, 0);
});

for (const direction of [
  "left", "right", "top", "bottom",
  "top-left", "top-right", "bottom-left", "bottom-right",
] as const) {
  test(`resizes the ${direction} border with the pointer`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto("/");
    const panel = page.getByRole("region", { name: "Data Panel" });
    const initial = await panel.boundingBox();
    if (!initial) throw new Error("Missing panel");
    await drag(page, initial.x + initial.width - 1, initial.y + initial.height / 2, -100, 0);
    const before = await panel.boundingBox();
    if (!before) throw new Error("Missing resized panel");
    const left = direction.includes("left");
    const right = direction.includes("right");
    const top = direction.includes("top");
    const bottom = direction.includes("bottom");
    const x = before.x + (left ? 2 : right ? before.width - 2 : before.width / 2);
    const y = before.y + (top ? 2 : bottom ? before.height - 2 : before.height / 2);
    await drag(page, x, y, left ? 20 : right ? -20 : 0, top ? 20 : bottom ? -20 : 0);
    const after = await panel.boundingBox();
    if (!after) throw new Error("Missing panel after resize");
    expect(after.width).toBeCloseTo(before.width - (left || right ? 20 : 0), 0);
    expect(after.height).toBeCloseTo(before.height - (top || bottom ? 20 : 0), 0);
    expect(after.x).toBeCloseTo(before.x + (left ? 20 : 0), 0);
    expect(after.y).toBeCloseTo(before.y + (top ? 20 : 0), 0);
  });
}

test("retains panel dimensions and clips it when the Data Area shrinks", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Data Panel" });
  const before = await panel.boundingBox();
  if (!before) throw new Error("Missing panel");
  await page.setViewportSize({ width: 320, height: 300 });
  const area = page.locator(".data-area");
  await expect.poll(async () => (await area.boundingBox())?.width).toBeLessThan(before.width);
  const clipped = await panel.boundingBox();
  if (!clipped) throw new Error("Missing clipped panel");
  expect(clipped.width).toBeCloseTo(before.width, 0);
  expect(clipped.height).toBeCloseTo(before.height, 0);
  await expect(area).toHaveCSS("overflow", "hidden");
  for (const [x, y, dx, dy] of [
    [clipped.x + 1, clipped.y + 25, 20, 0],
    [clipped.x + 25, clipped.y + 1, 0, 20],
    [clipped.x + 2, clipped.y + 2, 20, 20],
  ]) {
    await drag(page, x, y, dx, dy);
    const after = await panel.boundingBox();
    expect(after?.width).toBeCloseTo(before.width, 0);
    expect(after?.height).toBeCloseTo(before.height, 0);
  }
});

test("enforces resize bounds and adapts the chart in both dimensions", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 1000 });
  await page.goto("/");
  await selectFile(page, "valid-activity.fit", await fixture("valid-activity.fit"));
  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await applyAxes(page);
  const panel = page.getByRole("region", { name: "Data Panel" });
  const chart = page.locator(".speed-chart svg");
  await expect(chart).toBeVisible();
  const before = await panel.boundingBox();
  const chartBefore = await chart.boundingBox();
  if (!before || !chartBefore) throw new Error("Missing panel or chart");

  await drag(page, before.x + before.width - 2, before.y + before.height - 2, -100, 100);
  await expect.poll(async () => (await chart.boundingBox())?.width).toBeLessThan(chartBefore.width);
  await expect.poll(async () => (await chart.boundingBox())?.height).toBeGreaterThan(chartBefore.height);

  const resized = await panel.boundingBox();
  if (!resized) throw new Error("Missing resized panel");
  await drag(page, resized.x + resized.width - 2, resized.y + resized.height - 2, -1000, -1000);
  const minimum = await panel.boundingBox();
  expect(minimum?.width).toBeCloseTo(200, 0);
  expect(minimum?.height).toBeCloseTo(200, 0);
  await expect(chart).toBeVisible();

  if (!minimum) throw new Error("Missing minimum-sized panel");
  await expect(page.locator(".data-panel__title")).toHaveCSS("height", "25px");
  await expect(page.getByRole("region", { name: "Panel options" })).toHaveCSS("height", "40px");
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Edit title" }).click();
  const editor = page.getByRole("textbox", { name: "Data panel title" });
  await expect(editor).toBeFocused();
  await editor.fill("Minimum panel");
  await editor.press("Enter");
  await expect(chart).toBeVisible();
  await drag(page, minimum.x + minimum.width - 2, minimum.y + minimum.height - 2, 2000, 2000);
  const maximum = await panel.boundingBox();
  const area = await page.locator(".data-area").boundingBox();
  if (!maximum || !area) throw new Error("Missing panel or Data Area");
  expect(maximum.width).toBeCloseTo(area.width, 0);
  expect(maximum.height).toBeCloseTo(area.height, 0);
});

test("starts blank and keeps an authorized local FIT selection local", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByText("No file selected")).toBeVisible();
  await expect(page.getByRole("button", { name: "Activity warnings" })).toHaveCount(0);
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);

  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  await page.getByRole("button", { name: "Options" }).click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Open file picker" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "valid-activity.fit",
    mimeType: "application/octet-stream",
    buffer: await fixture("valid-activity.fit"),
  });

  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
  expect(requests).toEqual([]);
  await expect(page.locator(".options-panel__filename")).toHaveText("valid-activity.fit");
});

test("disables the screen while the file picker opens and remains disabled until selection", async ({
  page,
}) => {
  await page.goto("/");
  const content = page.locator(".activity-screen__content");
  await page.getByRole("button", { name: "Options" }).click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Open file picker" }).click();
  const chooser = await chooserPromise;

  await expect(content).toHaveAttribute("inert", "");
  await expect(page.getByRole("status", { name: "Opening activity file picker" })).toBeVisible();
  await expect(page.getByTestId("file-picker-backdrop")).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.getByRole("status", { name: "Opening activity file picker" })).toHaveCount(0);
  await expect(page.getByTestId("file-picker-backdrop")).toBeVisible();
  await expect(content).toHaveAttribute("inert", "");

  await chooser.setFiles({
    name: "valid-activity.fit",
    mimeType: "application/octet-stream",
    buffer: await fixture("valid-activity.fit"),
  });
  await expect(page.getByTestId("file-picker-backdrop")).toHaveCount(0);
  await expect(content).not.toHaveAttribute("inert", "");
  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await expect(page.locator(".speed-chart svg")).toHaveCount(0);
});

test("reenables the screen when the file picker is cancelled", async ({
  page,
}) => {
  await page.goto("/");
  const content = page.locator(".activity-screen__content");
  await page.getByRole("button", { name: "Options" }).click();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Open file picker" }).click();
  await chooserPromise;

  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.getByTestId("file-picker-backdrop")).toBeVisible();
  await page.getByLabel("Activity file").dispatchEvent("cancel");
  await expect(page.getByTestId("file-picker-backdrop")).toHaveCount(0);
  await expect(content).not.toHaveAttribute("inert", "");
});

test("loads a FIT activity and renders the selected labeled chart", async ({
  page,
}) => {
  await page.goto("/");
  await selectFile(page, "valid-activity.fit", await fixture("valid-activity.fit"));
  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
  await applyAxes(page);
  await expect(
    page.getByRole("figure", { name: "Record timestamp (raw) versus Speed (m/s): valid-activity.fit" }),
  ).toBeVisible();
  await expect(page.locator("figure.speed-chart")).toBeVisible();
  await expect(page.locator(".data-panel__chart")).not.toContainText("Speed over elapsed time");
  await expect(page.locator(".data-panel__chart")).not.toContainText("valid-activity.fit");
  await expect(page.getByText("Record timestamp (raw)", { exact: true })).toBeVisible();
  await expect(page.getByText("Speed (m/s)", { exact: true })).toBeVisible();
  await expect(page.locator(".speed-chart svg")).toBeVisible();
  await expect(page.locator(".speed-chart .recharts-line-curve")).toBeVisible();
  await expect(page.locator(".speed-chart .recharts-line-dots")).toHaveCount(0);
});

test("renders missing-speed and recorded-pause gaps in the chart", async ({
  page,
}) => {
  await page.goto("/");
  await selectFile(
    page,
    "incomplete-data.fit",
    await fixture("incomplete-data.fit"),
  );
  await expect(page.getByText("incomplete-data.fit", { exact: true })).toBeVisible();
  await applyAxes(page);

  const warning = page.getByRole("button", { name: "Activity warnings" });
  const tooltip = page.getByRole("tooltip", { includeHidden: true });
  await expect(warning).toBeVisible();
  await expect(warning).toHaveAccessibleDescription(
    "Omitted 1 record without timestamps from the elapsed-time timeline. Speed is missing from 1 record.",
  );
  await expect(tooltip).toBeHidden();
  await expect(page.locator(".data-panel__chart")).not.toContainText("without timestamps");
  const optionsButton = await page.getByRole("button", { name: "Options" }).boundingBox();
  const warningBox = await warning.boundingBox();
  const filenameBox = await page.getByText("incomplete-data.fit", { exact: true }).boundingBox();
  if (!optionsButton || !warningBox || !filenameBox) throw new Error("Missing options controls");
  expect(optionsButton.x + optionsButton.width).toBeLessThanOrEqual(warningBox.x);
  expect(warningBox.x + warningBox.width).toBeLessThanOrEqual(filenameBox.x);
  await warning.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("Omitted 1 record without timestamps from the elapsed-time timeline.");
  await expect(tooltip).toContainText("Speed is missing from 1 record.");
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();
  await page.getByRole("button", { name: "Options" }).focus();
  await page.keyboard.press("Tab");
  await expect(warning).toBeFocused();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(tooltip).toBeHidden();
  const missingSpeedPath = await page
    .locator("path.recharts-line-curve")
    .first()
    .getAttribute("d");
  expect((missingSpeedPath?.match(/M/g) ?? []).length).toBeGreaterThan(1);

  const panel = page.getByRole("region", { name: "Data Panel" });
  const panelBefore = await panel.boundingBox();
  if (!panelBefore) throw new Error("Missing panel");
  await drag(
    page,
    panelBefore.x + panelBefore.width - 2,
    panelBefore.y + panelBefore.height - 2,
    -2000,
    -2000,
  );
  await warning.hover();
  const panelMinimum = await panel.boundingBox();
  const tooltipBox = await tooltip.boundingBox();
  if (!panelMinimum || !tooltipBox) throw new Error("Missing panel or warning hint");
  expect(panelMinimum.width).toBe(200);
  expect(panelMinimum.height).toBe(200);
  expect(tooltipBox.y).toBeGreaterThanOrEqual(panelMinimum.y + 2);
  expect(tooltipBox.x + tooltipBox.width).toBeLessThanOrEqual(panelMinimum.x + panelMinimum.width - 2);
  await page.mouse.move(0, 0);

  await selectFile(page, "recorded-pause.fit", await fixture("recorded-pause.fit"));
  await expect(
    page.getByRole("figure", { name: "Record timestamp (raw) versus Speed (m/s): recorded-pause.fit" }),
  ).toBeVisible();
  await expect(warning).toHaveCount(0);
  const pausePath = await page
    .locator("path.recharts-line-curve")
    .first()
    .getAttribute("d");
  expect((pausePath?.match(/M/g) ?? []).length).toBeGreaterThan(1);
});

test("explains unsupported GPX and corrupt FIT files and loads an activity without speed", async ({
  page,
}) => {
  await page.goto("/");

  await selectFile(page, "unsupported.gpx", await fixture("unsupported.gpx"));
  await expectImportError(page,
    "Only FIT files are supported. Please choose a FIT file.",
  );
  await dismissImportError(page);

  await selectFile(page, "no-speed.fit", await fixture("no-speed.fit"));
  await expect(page.getByText("no-speed.fit", { exact: true })).toBeVisible();
  await expect(page.getByRole("alertdialog", { name: "Activity import failed" })).toHaveCount(0);

  const corrupt = Buffer.from(await fixture("valid-activity.fit"));
  const checksumIndex = corrupt.length - 1;
  corrupt.writeUInt8(corrupt.readUInt8(checksumIndex) ^ 0xff, checksumIndex);
  await selectFile(page, "corrupt.fit", corrupt);
  await expectImportError(page,
    "The FIT file is corrupt, incomplete, or failed integrity validation.",
  );
  await expect(page.getByRole("figure")).toHaveCount(0);
  await dismissImportError(page);
});

test("retains the previous chart when a replacement FIT file is corrupt", async ({
  page,
}) => {
  await page.goto("/");
  await selectFile(page, "valid-activity.fit", await fixture("valid-activity.fit"));
  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await applyAxes(page);
  await expect(
    page.getByRole("figure", { name: "Record timestamp (raw) versus Speed (m/s): valid-activity.fit" }),
  ).toBeVisible();

  const corrupt = Buffer.from(await fixture("valid-activity.fit"));
  const checksumIndex = corrupt.length - 1;
  corrupt.writeUInt8(corrupt.readUInt8(checksumIndex) ^ 0xff, checksumIndex);
  await selectFile(page, "corrupt-replacement.fit", corrupt);

  await expectImportError(page, /corrupt|integrity/i);
  await expect(
    page.locator("figure.speed-chart"),
  ).toHaveAttribute("aria-label", "Record timestamp (raw) versus Speed (m/s): valid-activity.fit");
  await expect(page.locator("figure.speed-chart svg")).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Record timestamp (raw) versus Speed (m/s): corrupt-replacement.fit" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.locator("figure.speed-chart svg")).toBeVisible();
});

test("a newer rapid file selection wins over a delayed older read", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalArrayBuffer = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function (this: File) {
      if (this.name !== "slow-valid.fit") {
        return originalArrayBuffer.call(this);
      }

      return new Promise<ArrayBuffer>((resolve, reject) => {
        window.setTimeout(() => {
          originalArrayBuffer.call(this).then(resolve, reject);
        }, 500);
      });
    };
  });
  await page.goto("/");

  await selectFile(page, "slow-valid.fit", await fixture("valid-activity.fit"));
  await expect(page.getByRole("status")).toContainText(
    "Validating activity file...",
  );
  await selectFile(page, "newest-zero.fit", await fixture("recorded-zero.fit"));
  await expect(page.getByText("newest-zero.fit", { exact: true })).toBeVisible();
  await expect(page.locator("figure.speed-chart")).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(page.getByText("newest-zero.fit", { exact: true })).toBeVisible();
  await expect(page.getByText("slow-valid.fit", { exact: true })).toHaveCount(0);
});

test("shows a 2-pixel inset resize border and supports pointer resizing and clipping", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await selectFile(page, "valid-activity.fit", await fixture("valid-activity.fit"));
  await expect(page.getByText("valid-activity.fit", { exact: true })).toBeVisible();
  await applyAxes(page);

  const panel = page.getByRole("region", { name: "Data Panel" });
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("border-top-width", "2px");
  await expect(panel).toHaveCSS("border-right-width", "2px");
  await expect(panel).toHaveCSS("border-bottom-width", "2px");
  await expect(panel).toHaveCSS("border-left-width", "2px");
  await expect(panel).toHaveCSS("border-style", "solid");
  await expect(panel).toHaveCSS("border-top-color", "rgb(184, 184, 184)");
  await expect(panel).toHaveCSS("border-left-color", "rgb(184, 184, 184)");
  await expect(panel).toHaveCSS("border-bottom-color", "rgb(215, 215, 215)");
  await expect(panel).toHaveCSS("border-right-color", "rgb(215, 215, 215)");

  const title = page.locator(".data-panel__title");
  const options = page.getByRole("region", { name: "Panel options" });
  await expect(title).toHaveCSS("height", "25px");
  await expect(options).toHaveCSS("height", "40px");

  const chart = page.locator(".speed-chart svg");
  await expect(chart).toBeVisible();
  const chartWidthBefore = (await chart.boundingBox())?.width ?? 0;

  async function dragPoint(
    startX: number,
    startY: number,
    deltaX: number,
    deltaY: number,
  ) {
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 5 });
    await page.mouse.up();
  }

  let box = await panel.boundingBox();
  if (!box) throw new Error("Data Panel has no layout box");
  const border = 1;

  await dragPoint(box.x + box.width - border, box.y + box.height / 2, -40, 0);
  let resized = await panel.boundingBox();
  expect(resized?.width).toBeLessThan(box.width);

  box = resized ?? box;
  await dragPoint(box.x + box.width / 2, box.y + box.height - border, 0, -30);
  resized = await panel.boundingBox();
  expect(resized?.height).toBeLessThan(box.height);

  box = resized ?? box;
  await dragPoint(box.x + border, box.y + box.height / 2, 30, 0);
  resized = await panel.boundingBox();
  expect(resized?.width).toBeLessThan(box.width);

  box = resized ?? box;
  await dragPoint(box.x + box.width / 2, box.y + border, 0, 30);
  resized = await panel.boundingBox();
  expect(resized?.height).toBeLessThan(box.height);

  for (const [xOffset, yOffset, deltaX, deltaY] of [
    [0, 0, 20, 20],
    [1, 0, -20, 20],
    [0, 1, 20, -20],
    [1, 1, -20, -20],
  ] as const) {
    box = (await panel.boundingBox()) ?? box;
    await dragPoint(
      box.x + xOffset * box.width,
      box.y + yOffset * box.height,
      deltaX,
      deltaY,
    );
  }

  const chartWidthAfter = (await chart.boundingBox())?.width ?? 0;
  expect(chartWidthAfter).not.toBe(chartWidthBefore);

  await page.setViewportSize({ width: 180, height: 180 });
  await page.waitForTimeout(100);
  const clippedBox = await panel.boundingBox();
  expect(clippedBox).not.toBeNull();
  expect(clippedBox?.width).toBeGreaterThanOrEqual(200);
  expect(clippedBox?.height).toBeGreaterThanOrEqual(200);

  const clippedBefore = await panel.boundingBox();
  if (!clippedBefore) throw new Error("Data Panel disappeared when clipped");
  await dragPoint(
    clippedBefore.x + clippedBefore.width - border,
    clippedBefore.y + clippedBefore.height / 2,
    30,
    0,
  );
  const clippedAfter = await panel.boundingBox();
  expect(clippedAfter?.width).toBe(clippedBefore.width);
  expect(clippedAfter?.height).toBe(clippedBefore.height);
});
