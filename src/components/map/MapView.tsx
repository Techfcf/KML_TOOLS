import { memo } from "react";
import type { ProjectInfo } from "../../types/auth";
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
  project: ProjectInfo | null;
  activeFileName: string;
  onSave: () => void;
  onSavedToSameFile: (fileName: string) => void;
  onOpenBucket: () => void;
}

export function MapView({
  state,
  snap,
  project,
  activeFileName,
  onSave,
  onSavedToSameFile,
  onOpenBucket,
}: Props) {
  return (
    <section className="map-area" id="editor">
      <MapToolbar onSave={onSave} onOpenBucket={onOpenBucket} hasData={state.hasData} />
      <div className="map-wrap">
        <MapCanvas />
        <OperationBar visible={state.inOperation} activeToolId={state.activeToolId} />
        <ParcelPopup
          snap={snap}
          hasData={state.hasData}
          project={project}
          activeFileName={activeFileName}
          onOpenSaveModal={onSave}
          onSavedToSameFile={onSavedToSameFile}
        />
        <HistoricalImagery />
        {!state.hasData && (
          <div className="map-empty-hint">
            <b>Start with Step 1</b>
            <span>Click “☁️ Bucket KMLs” to load from your project folder, or “📂 Upload KML” from disk.</span>
          </div>
        )}
      </div>
    </section>
  );
}
