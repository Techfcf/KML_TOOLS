import type { ApprovalStatus, EngineCommand, EngineState, WaybackState } from "../types/engine";

type EngineFn = (...args: unknown[]) => unknown;

/**
 * Typed bridge to the GIS engine. The engine defines plain global functions
 * (window.activateDraw, window.downloadKML …); React never touches them directly.
 */
export function runEngine(command: EngineCommand, ...args: unknown[]): void {
  const fn = (window as unknown as Record<string, EngineFn | undefined>)[command];
  if (typeof fn !== "function") {
    console.warn(`GIS engine command not available yet: ${command}`);
    return;
  }
  fn(...args);
}

export function loadKmlText(kmlText: string, fileName: string, mode: "replace" | "add" = "replace"): void {
  const fn = (window as unknown as {
    gisLoadKMLText?: (text: string, name: string, mode: string) => void;
  }).gisLoadKMLText;
  if (typeof fn !== "function") {
    throw new Error("GIS engine is not ready yet.");
  }
  fn(kmlText, fileName, mode);
}

export function exportKmlString(onlyIndex?: number): { kml: string; exportedCount: number } {
  const fn = (window as unknown as {
    gisExportKMLString?: (idx?: number) => { kml: string; exportedCount: number };
  }).gisExportKMLString;
  if (typeof fn !== "function") {
    throw new Error("GIS engine is not ready yet.");
  }
  return fn(onlyIndex);
}

export function setParcelApprovalStatus(index: number, status: ApprovalStatus): boolean {
  const fn = (window as unknown as {
    gisSetParcelApprovalStatus?: (idx: number, s: ApprovalStatus) => boolean;
  }).gisSetParcelApprovalStatus;
  if (typeof fn !== "function") return false;
  return fn(index, status);
}

export function setParcelVisible(index: number, visible: boolean, selectToo = false): boolean {
  const fn = (window as unknown as {
    gisSetParcelVisible?: (idx: number, v: boolean, s?: boolean) => boolean;
  }).gisSetParcelVisible;
  if (typeof fn !== "function") return false;
  return fn(index, visible, selectToo);
}

export function setParcelsVisible(indices: number[], visible: boolean): boolean {
  const fn = (window as unknown as {
    gisSetParcelsVisible?: (idxs: number[], v: boolean) => boolean;
  }).gisSetParcelsVisible;
  if (typeof fn !== "function") return false;
  return fn(indices, visible);
}

export function getWaybackSnapshot(): WaybackState | null {
  const win = window as unknown as {
    gisWaybackSnapshot?: () => WaybackState;
    __gisWaybackState?: WaybackState;
  };
  if (typeof win.gisWaybackSnapshot === "function") return win.gisWaybackSnapshot();
  return win.__gisWaybackState ?? null;
}

export function selectWaybackLayer(index: number): void {
  const fn = (window as unknown as { gisSelectWayback?: (idx: number) => void }).gisSelectWayback;
  if (typeof fn === "function") fn(index);
}

export function stepWaybackLayer(direction: -1 | 1): void {
  const fn = (window as unknown as { gisStepWayback?: (dir: number) => void }).gisStepWayback;
  if (typeof fn === "function") fn(direction);
}

const byId = (id: string) => document.getElementById(id);
const isEnabled = (id: string) => {
  const el = byId(id) as HTMLButtonElement | null;
  return !!el && !el.disabled;
};

/** Reads the engine's current state from the DOM it maintains. */
export function readEngineState(): EngineState {
  const list = byId("polygonList");
  const editedBadge = list?.querySelector(".edited-category .feature-category-heading span");
  return {
    featureCount: list ? list.querySelectorAll(".polygon-item").length : 0,
    editedCount: Number(editedBadge?.textContent || 0),
    hasData: isEnabled("saveTool"),
    hasSelection: isEnabled("deleteTool") && !!list?.querySelector(".polygon-item.selected"),
    inOperation: isEnabled("cancelTool"),
    activeToolId: document.querySelector(".tool.active")?.id ?? "",
    statusText: byId("status")?.textContent ?? "",
  };
}

export const sameState = (a: EngineState, b: EngineState) =>
  (Object.keys(a) as (keyof EngineState)[]).every((k) => a[k] === b[k]);
