import { useEffect, useRef } from "react";
import { runEngine } from "../services/gisEngine";
import type { LiveSnapshot } from "../types/engine";

/**
 * After a KML is uploaded, select its first parcel automatically
 * (the engine then highlights it and zooms to it).
 */
export function useAutoSelectFirst(snap: LiveSnapshot | null) {
  const pending = useRef(false);
  const prevCount = useRef(0);

  // Any new file chosen → select its first parcel once it has loaded.
  useEffect(() => {
    const input = document.getElementById("kmlFile");
    const onChange = () => { pending.current = true; };
    input?.addEventListener("change", onChange);
    return () => input?.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!snap) return;
    const count = snap.features.length;
    const justLoaded = prevCount.current === 0 && count > 0;
    prevCount.current = count;
    if ((pending.current || justLoaded) && count > 0 && snap.mode === "select") {
      pending.current = false;
      // After "Add to current", select the first NEW parcel; otherwise parcel 1.
      const first = Math.min((window as unknown as { gisFirstNewIndex?: number }).gisFirstNewIndex ?? 0, count - 1);
      if (snap.selectedIndex !== first) runEngine("selectPolygon", first);
    }
  }, [snap]);
}
