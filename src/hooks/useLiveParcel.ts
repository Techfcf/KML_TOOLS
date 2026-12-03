import { useEffect, useState } from "react";
import type { LiveSnapshot } from "../types/engine";

type SnapshotFn = () => LiveSnapshot;
const POLL_MS = 150;

/**
 * Reads window.gisLiveSnapshot() several times a second so the right panel
 * follows vertex drags, drawing clicks, undo/redo etc. React only re-renders
 * when the geometry or selection actually changed.
 */
export function useLiveParcel(enabled: boolean): LiveSnapshot | null {
  const [snap, setSnap] = useState<LiveSnapshot | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let lastKey = "";
    const tick = () => {
      const fn = (window as unknown as { gisLiveSnapshot?: SnapshotFn }).gisLiveSnapshot;
      if (!fn) return;
      const next = fn();
      const key = JSON.stringify([next.selectedIndex, next.mode, next.features, next.selected?.geometry, next.drawing?.coordinates]);
      if (key !== lastKey) {
        lastKey = key;
        setSnap(next);
      }
    };
    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [enabled]);

  return snap;
}
