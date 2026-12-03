import type { EngineCommand, EngineState } from "../types/engine";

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
