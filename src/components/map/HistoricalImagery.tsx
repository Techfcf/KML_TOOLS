import { EngineButton } from "../common/EngineButton";
import { memo, useEffect, useRef, useState } from "react";
import { runEngine } from "../../services/gisEngine";

/** Esri Wayback controls. The engine fills the date/status and enables the slider. */
const Controls = memo(function Controls() {
  const slider = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = slider.current;
    if (!el) return;
    const preview = () => runEngine("previewWaybackIndex", el.value);
    const select = () => runEngine("selectWaybackIndex", el.value);
    el.addEventListener("input", preview);
    el.addEventListener("change", select);
    return () => {
      el.removeEventListener("input", preview);
      el.removeEventListener("change", select);
    };
  }, []);

  return (
    <div id="waybackControl">
      <div id="waybackDate" className="wayback-date">Current Google Satellite</div>
      <input ref={slider} id="waybackSlider" type="range" min="0" max="0" step="1" defaultValue="0" disabled />
      <div className="btn-row">
        <EngineButton id="waybackOlder" className="btn btn-ghost" startsDisabled onClick={() => runEngine("stepWayback", -1)}>◀ Older</EngineButton>
        <EngineButton id="waybackNewer" className="btn btn-ghost" startsDisabled onClick={() => runEngine("stepWayback", 1)}>Newer ▶</EngineButton>
      </div>
      <button type="button" className="btn btn-secondary btn-block" onClick={() => runEngine("clearWaybackImagery")}>🛰 Back to current imagery</button>
      <div id="waybackStatus" className="hint">Historical imagery is added as an overlay on top of Google Satellite.</div>
    </div>
  );
});

export function HistoricalImagery() {
  const [open, setOpen] = useState(false);
  return (
    <div className="map-float top-right">
      <button type="button" className="float-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        🛰 Historical imagery
      </button>
      <div id="waybackPopup" className="float-panel" hidden={!open}>
        <div className="float-panel-head">
          <b>Historical Imagery — Esri Wayback</b>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>×</button>
        </div>
        <Controls />
      </div>
    </div>
  );
}
