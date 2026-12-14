export const MIN_PANEL_SIZE_PX = 200;

export interface DataAreaSize {
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface PanelSource {
  readonly handleId: string | null;
  readonly fileName: string | null;
}

export type PanelSourceState =
  | { readonly status: "none" }
  | {
      readonly status: "available";
      readonly handleId: string | null;
      readonly fileName: string;
    }
  | {
      readonly status: "unavailable";
      readonly handleId: string | null;
      readonly fileName: string;
    };

export interface PanelSetup {
  readonly title: string;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly horizontalDataField: string | null;
  readonly verticalDataField: string | null;
  readonly source: PanelSource;
}

export interface SavedPanelSetup extends PanelSetup {
  readonly id: string;
  readonly ownerId: "default";
}

export interface LivePanel {
  readonly id: string;
  readonly label: string;
  readonly current: PanelSetup;
  readonly persisted: boolean;
  readonly revision: string | null;
  readonly baseline: PanelSetup | null;
}

export function createLivePanel(
  id: string, label: string, current: PanelSetup, baseline: PanelSetup | null, revision: string | null,
): LivePanel {
  if (revision !== null && baseline === null) throw new Error("A saved panel requires a baseline.");
  return { id, label, current, baseline, revision, persisted: revision !== null };
}

export function isPanelSetupDirty(current: PanelSetup, saved: PanelSetup | null): boolean {
  return saved === null ||
    current.title !== saved.title ||
    current.xPx !== saved.xPx || current.yPx !== saved.yPx ||
    current.widthPx !== saved.widthPx || current.heightPx !== saved.heightPx ||
    current.horizontalDataField !== saved.horizontalDataField ||
    current.verticalDataField !== saved.verticalDataField ||
    current.source.fileName !== saved.source.fileName ||
    current.source.handleId !== saved.source.handleId;
}

export function createDefaultPanelSetup(dataArea: DataAreaSize): PanelSetup {
  return {
    title: "",
    xPx: 0,
    yPx: 0,
    widthPx: Math.max(Math.floor(dataArea.widthPx), MIN_PANEL_SIZE_PX),
    heightPx: Math.max(Math.floor(dataArea.heightPx / 2), MIN_PANEL_SIZE_PX),
    horizontalDataField: null,
    verticalDataField: null,
    source: { handleId: null, fileName: null },
  };
}

export function createAddedPanelSetup(
  viewport: DataAreaSize,
  dataArea: DataAreaSize & { readonly leftPx: number; readonly topPx: number },
): PanelSetup {
  const widthPx = 300;
  const heightPx = 200;
  return {
    title: "",
    xPx: Math.max(0, Math.min(
      Math.round(viewport.widthPx / 2 - widthPx / 2 - dataArea.leftPx),
      Math.floor(dataArea.widthPx - widthPx),
    )),
    yPx: Math.max(0, Math.min(
      Math.round(viewport.heightPx / 2 - heightPx / 2 - dataArea.topPx),
      Math.floor(dataArea.heightPx - heightPx),
    )),
    widthPx,
    heightPx,
    horizontalDataField: null,
    verticalDataField: null,
    source: { handleId: null, fileName: null },
  };
}

export type PanelResizeDirection =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export function clampPanelPosition(
  setup: PanelSetup,
  dataArea: DataAreaSize,
): PanelSetup {
  return {
    ...setup,
    xPx: Math.max(0, Math.min(setup.xPx, dataArea.widthPx - setup.widthPx)),
    yPx: Math.max(0, Math.min(setup.yPx, dataArea.heightPx - setup.heightPx)),
  };
}

export function dragPanel(
  setup: PanelSetup,
  deltaXPx: number,
  deltaYPx: number,
  dataArea: DataAreaSize,
): PanelSetup {
  return clampPanelPosition(
    {
      ...setup,
      xPx: setup.xPx + deltaXPx,
      yPx: setup.yPx + deltaYPx,
    },
    dataArea,
  );
}

export const movePanel = dragPanel;

export function resizePanel(
  setup: PanelSetup,
  direction: PanelResizeDirection,
  deltaXPx: number,
  deltaYPx: number,
  dataArea: DataAreaSize,
): PanelSetup {
  if (
    dataArea.widthPx < setup.widthPx ||
    dataArea.heightPx < setup.heightPx
  ) {
    return setup;
  }

  let left = setup.xPx;
  let top = setup.yPx;
  let right = setup.xPx + setup.widthPx;
  let bottom = setup.yPx + setup.heightPx;

  if (direction.includes("left")) {
    left = Math.max(0, Math.min(right - MIN_PANEL_SIZE_PX, left + deltaXPx));
  }
  if (direction.includes("right")) {
    right = Math.max(left + MIN_PANEL_SIZE_PX, Math.min(dataArea.widthPx, right + deltaXPx));
  }
  if (direction.includes("top")) {
    top = Math.max(0, Math.min(bottom - MIN_PANEL_SIZE_PX, top + deltaYPx));
  }
  if (direction.includes("bottom")) {
    bottom = Math.max(top + MIN_PANEL_SIZE_PX, Math.min(dataArea.heightPx, bottom + deltaYPx));
  }

  return {
    ...setup,
    xPx: left,
    yPx: top,
    widthPx: right - left,
    heightPx: bottom - top,
  };
}

export function normalizePanelTitle(title: string): string {
  return title.slice(0, 200);
}

export function truncatePanelTitle(title: string, maximumCharacters: number): string {
  if (title.length <= maximumCharacters) {
    return title;
  }
  if (maximumCharacters <= 3) {
    return ".".repeat(maximumCharacters);
  }
  return `${title.slice(0, maximumCharacters - 3)}...`;
}
