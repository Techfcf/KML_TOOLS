import { memo } from "react";
import type { EngineState, LiveSnapshot } from "../../types/engine";
import { ParcelPopup } from "../details/ParcelPopup";
import { HistoricalImagery } from "./HistoricalImagery";
import { MapToolbar } from "./MapToolbar";
import { OperationBar } from "./OperationBar";

/** Google Map container + engine's floating drawing hint. Never re-rendered. */
const MapCanvas = memo(function MapCanvas() {
  return (
    <>
      <div id="map" className="map-canvas" />
      <div id="drawingMessage" className="drawing-message" />
    </>
  );
});

interface Props {
  state: EngineState;
  snap: LiveSnapshot | null;
  onSave: () => void;
}

export function MapView({ state, snap, onSave }: Props) {
  return (
    <section className="map-area" id="editor">
      <MapToolbar onSave={onSave} hasData={state.hasData} />
      <div className="map-wrap">
        <MapCanvas />
        <OperationBar visible={state.inOperation} activeToolId={state.activeToolId} />
        <ParcelPopup snap={snap} />
        <HistoricalImagery />
        {!state.hasData && (
          <div className="map-empty-hint">
            <b>Start with Step 1</b>
            <span>Click “📂 Upload KML” to open your parcel file.</span>
          </div>
        )}
      </div>
    </section>
  );
}
