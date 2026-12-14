import { describe, expect, it } from "vitest";
import * as panelSetup from "../../src/domain/panelSetup.ts";
import {
  clampPanelPosition,
  createDefaultPanelSetup,
  dragPanel,
  isPanelSetupDirty,
  normalizePanelTitle,
  resizePanel,
  truncatePanelTitle,
  type PanelSetup,
} from "../../src/domain/panelSetup.ts";

function createAddedSetup(
  viewport: { widthPx: number; heightPx: number },
  dataArea: { leftPx: number; topPx: number; widthPx: number; heightPx: number },
): PanelSetup {
  const create: unknown = Reflect.get(panelSetup, "createAddedPanelSetup");
  if (typeof create !== "function") {
    throw new Error("createAddedPanelSetup must provide viewport-centered creation geometry");
  }
  return create(viewport, dataArea);
}

describe("added panel geometry (T018)", () => {
  it("creates an empty 300 by 200 panel centered on the viewport, in Data Area coordinates", () => {
    expect(createAddedSetup(
      { widthPx: 900, heightPx: 700 },
      { leftPx: 2, topPx: 32, widthPx: 896, heightPx: 666 },
    )).toEqual({
      title: "", xPx: 298, yPx: 218, widthPx: 300, heightPx: 200,
      horizontalDataField: null, verticalDataField: null,
      source: { fileName: null, handleId: null },
    });
  });

  it.each([
    ["width", { leftPx: 100, topPx: 50, widthPx: 250, heightPx: 500 }, 0, 200],
    ["height", { leftPx: 100, topPx: 50, widthPx: 500, heightPx: 150 }, 200, 0],
    ["both dimensions", { leftPx: 100, topPx: 50, widthPx: 250, heightPx: 150 }, 0, 0],
  ])("clips an undersized %s independently without reducing panel dimensions", (_dimension, area, xPx, yPx) => {
    expect(createAddedSetup({ widthPx: 900, heightPx: 700 }, area))
      .toMatchObject({ xPx, yPx, widthPx: 300, heightPx: 200 });
  });

  it.each([
    [{ leftPx: 500, topPx: 400, widthPx: 500, heightPx: 400 }, 0, 0],
    [{ leftPx: 0, topPx: 0, widthPx: 350, heightPx: 220 }, 50, 20],
  ])("clamps each viewport-centered coordinate to the available boundary", (area, xPx, yPx) => {
    expect(createAddedSetup({ widthPx: 900, heightPx: 700 }, area))
      .toMatchObject({ xPx, yPx, widthPx: 300, heightPx: 200 });
  });

  it.each([
    [{ widthPx: 250, heightPx: 500 }, 0, 300],
    [{ widthPx: 500, heightPx: 150 }, 200, 0],
  ])("clamps each position independently when only one axis is clipped", (area, xPx, yPx) => {
    const setup = { ...createDefaultPanelSetup(area), xPx: 450, yPx: 450, widthPx: 300, heightPx: 200 };
    expect(clampPanelPosition(setup, area)).toMatchObject({ xPx, yPx, widthPx: 300, heightPx: 200 });
  });

  it("enforces the 200 by 200 minimum when resizing an added panel", () => {
    const setup = {
      ...createDefaultPanelSetup({ widthPx: 900, heightPx: 700 }),
      xPx: 200, yPx: 100, widthPx: 300, heightPx: 250,
    };
    expect(resizePanel(setup, "bottom-right", -500, -500, { widthPx: 900, heightPx: 700 }))
      .toMatchObject({ xPx: 200, yPx: 100, widthPx: 200, heightPx: 200 });
  });
});

describe("createDefaultPanelSetup", () => {
  it("uses the Data Area width and half its height at the upper-left corner", () => {
    expect(createDefaultPanelSetup({ widthPx: 900, heightPx: 600 })).toEqual({
      title: "",
      xPx: 0,
      yPx: 0,
      widthPx: 900,
      heightPx: 300,
      horizontalDataField: null,
      verticalDataField: null,
      source: { handleId: null, fileName: null },
    });
  });

  it("keeps both panel dimensions at least 200 pixels", () => {
    expect(createDefaultPanelSetup({ widthPx: 120, heightPx: 300 })).toEqual({
      title: "",
      xPx: 0,
      yPx: 0,
      widthPx: 200,
      heightPx: 200,
      horizontalDataField: null,
      verticalDataField: null,
      source: { handleId: null, fileName: null },
    });
  });

  it("uses the Data Area upper-left and applies minimum dimensions independently", () => {
    expect(createDefaultPanelSetup({ widthPx: 150, heightPx: 500 })).toEqual({
      title: "",
      xPx: 0,
      yPx: 0,
      widthPx: 200,
      heightPx: 250,
      horizontalDataField: null,
      verticalDataField: null,
      source: { handleId: null, fileName: null },
    });
  });
});

describe("axis setup dirtiness", () => {
  const legacy = createDefaultPanelSetup({ widthPx: 800, heightPx: 600 });
  const configured = { ...legacy, horizontalDataField: "distance", verticalDataField: "enhanced_speed" };

  it("compares horizontal and vertical selections independently, including null legacy values", () => {
    expect(isPanelSetupDirty({ ...legacy }, legacy)).toBe(false);
    expect(isPanelSetupDirty({ ...legacy, horizontalDataField: "distance" }, legacy)).toBe(true);
    expect(isPanelSetupDirty({ ...legacy, verticalDataField: "enhanced_speed" }, legacy)).toBe(true);
    expect(isPanelSetupDirty({ ...configured, horizontalDataField: null }, configured)).toBe(true);
    expect(isPanelSetupDirty({ ...configured, verticalDataField: null }, configured)).toBe(true);
    expect(isPanelSetupDirty({ ...configured }, configured)).toBe(false);
  });
});

describe("panel geometry", () => {
  it("moves by CSS pixels and clamps the result to the Data Area", () => {
    const setup = createDefaultPanelSetup({ widthPx: 500, heightPx: 400 });
    expect(
      dragPanel(setup, 150, 80, { widthPx: 500, heightPx: 400 }),
    ).toMatchObject({ xPx: 0, yPx: 80 });
  });

  it("clamps dragging against both Data Area boundaries", () => {
    const setup = {
      ...createDefaultPanelSetup({ widthPx: 500, heightPx: 400 }),
      widthPx: 200,
      heightPx: 150,
    };
    expect(
      dragPanel(setup, 1000, 1000, { widthPx: 500, heightPx: 400 }),
    ).toMatchObject({ xPx: 300, yPx: 250 });
  });

  it("clamps CSS-pixel movement to the available Data Area", () => {
    const setup = createDefaultPanelSetup({ widthPx: 800, heightPx: 600 });
    expect(
      clampPanelPosition({ ...setup, xPx: 700, yPx: 550 }, { widthPx: 800, heightPx: 600 }),
    ).toMatchObject({ xPx: 0, yPx: 300 });
  });

  it("keeps side and corner resizing at 200 pixels and available-area limits", () => {
    const setup = createDefaultPanelSetup({ widthPx: 500, heightPx: 400 });
    expect(
      resizePanel(setup, "right", -300, 0, { widthPx: 500, heightPx: 400 }),
    ).toMatchObject({ xPx: 0, widthPx: 200 });
    expect(
      resizePanel(setup, "bottom-right", 300, 300, { widthPx: 500, heightPx: 400 }),
    ).toMatchObject({ widthPx: 500, heightPx: 400 });
  });

  it("does not resize when the Data Area is smaller than the panel", () => {
    const setup = createDefaultPanelSetup({ widthPx: 500, heightPx: 600 });
    expect(
      resizePanel(setup, "bottom-right", 100, 100, { widthPx: 480, heightPx: 580 }),
    ).toEqual(setup);
  });
});

describe("panel titles", () => {
  it("retains only the first 200 characters", () => {
    expect(normalizePanelTitle("a".repeat(220))).toHaveLength(200);
  });

  it("displays overflow with three dots without changing the saved value", () => {
    expect(truncatePanelTitle("A very long title", 8)).toBe("A ver...");
  });
});
