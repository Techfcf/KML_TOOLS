import { useEffect, useState } from "react";
import { readEngineState, sameState } from "../services/gisEngine";
import type { EngineState } from "../types/engine";

const EMPTY: EngineState = {
  featureCount: 0, editedCount: 0, hasData: false, hasSelection: false,
  inOperation: false, activeToolId: "selectTool", statusText: "Loading…",
};

/**
 * Keeps React in sync with the engine: whenever the engine changes the
 * page (enables a button, redraws the feature list, writes a status), we
 * re-read the state. React only re-renders when something actually changed.
 */
export function useEngineState(rootId: string, enabled: boolean): EngineState {
  const [state, setState] = useState<EngineState>(EMPTY);

  useEffect(() => {
    if (!enabled) return;
    const root = document.getElementById(rootId);
    if (!root) return;
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = readEngineState();
        setState((prev) => (sameState(prev, next) ? prev : next));
      });
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ["disabled", "class"],
    });
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [rootId, enabled]);

  return state;
}
