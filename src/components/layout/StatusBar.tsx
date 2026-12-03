import { memo } from "react";
import type { EngineState } from "../../types/engine";

/** #status is written by the engine — rendered once, never re-rendered by React. */
const EngineStatus = memo(function EngineStatus() {
  return <div id="status" className="status-text">Loading map…</div>;
});

export function StatusBar({ state }: { state: EngineState }) {
  return (
    <div className="status-bar" aria-live="polite">
      <span className="status-label">Status</span>
      <EngineStatus />
      <span className="status-chip">{state.featureCount} parcels</span>
      <span className="status-chip">{state.editedCount} edited</span>
      <span className="status-chip ok">Google Earth area</span>
    </div>
  );
}
