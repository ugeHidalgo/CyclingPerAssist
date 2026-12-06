import { describe, expect, it } from "vitest";
import { createDefaultPanelSetup, isPanelSetupDirty } from "../../src/domain/panelSetup.ts";

describe("panel setup axes", () => {
  it("defaults both axes to null for legacy-compatible setups", () => {
    expect(createDefaultPanelSetup({ widthPx: 800, heightPx: 600 })).toMatchObject({
      horizontalDataField: null,
      verticalDataField: null,
    });
  });

  it("includes each axis identifier in dirty-state comparison", () => {
    const saved = createDefaultPanelSetup({ widthPx: 800, heightPx: 600 });
    expect(isPanelSetupDirty({ ...saved, horizontalDataField: "distance" }, saved)).toBe(true);
    expect(isPanelSetupDirty({ ...saved, verticalDataField: "enhanced_speed" }, saved)).toBe(true);
  });
});
