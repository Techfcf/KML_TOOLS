import { useEffect, useState } from "react";
import { getWaybackSnapshot, selectWaybackLayer, stepWaybackLayer } from "../../services/gisEngine";
import type { WaybackLayerInfo, WaybackState } from "../../types/engine";

const EMPTY_WAYBACK: WaybackState = {
  layers: [],
  selectedIndex: -1,
  statusText: "Loading available Esri Wayback imagery...",
  loading: true,
  error: false,
  mapZoom: null,
  nativeZoom: null,
  metersPerPx: null,
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatLayerDate(layer: WaybackLayerInfo | null): string {
  if (!layer) return "Current Google Satellite";
  if (layer.year && layer.month && layer.day) {
    const mon = MONTHS[layer.month - 1] ?? String(layer.month).padStart(2, "0");
    return `${String(layer.day).padStart(2, "0")} ${mon} ${layer.year}`;
  }
  return layer.title || String(layer.year || "Historical");
}

export function HistoricalImagery() {
  const [open, setOpen] = useState(false);
  const [wayback, setWayback] = useState<WaybackState>(() => getWaybackSnapshot() ?? EMPTY_WAYBACK);
  const [previewStop, setPreviewStop] = useState<number | null>(null);

  useEffect(() => {
    const sync = () => {
      const snap = getWaybackSnapshot();
      if (snap) {
        setWayback(snap);
        setPreviewStop(null);
      }
    };
    sync();

    const onWayback = (ev: Event) => {
      const custom = ev as CustomEvent<WaybackState>;
      if (custom.detail) {
        setWayback(custom.detail);
        setPreviewStop(null);
      } else {
        sync();
      }
    };
    window.addEventListener("gis:wayback", onWayback);
    return () => window.removeEventListener("gis:wayback", onWayback);
  }, []);

  const { layers, selectedIndex, statusText, loading, error, mapZoom, nativeZoom, metersPerPx } = wayback;
  const totalHistorical = layers.length;
  const liveStop = totalHistorical; // Rightmost stop on the scale = Current Google Satellite
  const committedStop = selectedIndex >= 0 && selectedIndex < totalHistorical ? selectedIndex : liveStop;
  const displayStop = previewStop !== null ? previewStop : committedStop;

  const activeLayer = displayStop >= 0 && displayStop < totalHistorical ? layers[displayStop] : null;
  const committedLayer = selectedIndex >= 0 && selectedIndex < totalHistorical ? layers[selectedIndex] : null;
  const isHistoricalActive = selectedIndex >= 0 && selectedIndex < totalHistorical;
  const isPreviewHistorical = displayStop >= 0 && displayStop < totalHistorical;

  const pct = liveStop > 0 ? (displayStop / liveStop) * 100 : 100;
  const firstYear = totalHistorical > 0 ? layers[0].year : null;
  const lastYear = totalHistorical > 0 ? layers[totalHistorical - 1].year : null;
  const isOverzoomed = isHistoricalActive && mapZoom !== null && nativeZoom !== null && mapZoom > nativeZoom;

  function formatScaleText(mpp: number | null): string {
    if (mpp === null || !Number.isFinite(mpp)) return "";
    if (mpp >= 1000) return `${(mpp / 1000).toFixed(1)} km/px`;
    if (mpp >= 10) return `${Math.round(mpp)} m/px`;
    return `${mpp.toFixed(2)} m/px`;
  }

  function commitStop(stop: number) {
    setPreviewStop(null);
    if (totalHistorical === 0) return;
    if (stop >= totalHistorical) {
      selectWaybackLayer(-1);
    } else {
      selectWaybackLayer(Math.max(0, Math.min(totalHistorical - 1, stop)));
    }
  }

  return (
    <div className="map-float top-right">
      <button
        type="button"
        className={`float-btn ge-toggle-btn${isHistoricalActive ? " active" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title="Compare historical satellite imagery over time (Esri Wayback)"
      >
        <span className="ge-clock-ico" aria-hidden>🕒</span>
        <span>Historical imagery</span>
        {isHistoricalActive && committedLayer && (
          <span className="ge-active-pill">{committedLayer.year}</span>
        )}
      </button>

      {/* Hidden engine compatibility element so legacy-engine.js status updates fire cleanly */}
      <span id="waybackStatus" hidden />

      <div id="waybackPopup" className="float-panel ge-timeline-panel" hidden={!open}>
        <div className="ge-panel-head">
          <div className="ge-panel-title">
            <span className="ge-clock-badge" aria-hidden>🕒</span>
            <div>
              <b>Historical Imagery</b>
              <small>Esri Wayback Archive &bull; Google Earth Timeline</small>
            </div>
          </div>
          <div className="ge-panel-actions">
            <button
              type="button"
              className={`ge-live-btn${!isHistoricalActive ? " is-live" : ""}`}
              onClick={() => selectWaybackLayer(-1)}
              disabled={!isHistoricalActive}
              title="Return to current Google Satellite imagery"
            >
              <span className="ge-live-dot" aria-hidden />
              Live
            </button>
            <button
              type="button"
              className="icon-btn ge-close-btn"
              aria-label="Close historical imagery"
              onClick={() => setOpen(false)}
            >
              &times;
            </button>
          </div>
        </div>

        <div className="ge-readout-row">
          <div className="ge-date-readout">
            <span className={`ge-year-badge${isPreviewHistorical ? " historical" : " live"}`}>
              {activeLayer ? activeLayer.year : "LIVE"}
            </span>
            <div className="ge-date-meta">
              <b>{formatLayerDate(activeLayer)}</b>
              <small>
                {previewStop !== null
                  ? "Release slider to load this year"
                  : isHistoricalActive
                    ? isOverzoomed
                      ? `Auto-adjusted from native z${nativeZoom} to zoom z${mapZoom}`
                      : "Esri Wayback overlay active over Google Satellite"
                    : "Showing current Google Satellite imagery"}
              </small>
            </div>
            {mapZoom !== null && (
              <div
                className={`ge-zoom-pill${isOverzoomed ? " scaled" : ""}`}
                title={
                  isOverzoomed
                    ? `Historical tile upscaled automatically from native zoom ${nativeZoom} so it stays visible at zoom ${mapZoom}`
                    : `Current map zoom level ${mapZoom}`
                }
              >
                <b>Zoom {mapZoom}</b>
                <small>
                  {isOverzoomed
                    ? `Auto z${nativeZoom}\u2192z${mapZoom}`
                    : nativeZoom !== null
                      ? `Native z${nativeZoom}`
                      : formatScaleText(metersPerPx)}
                </small>
              </div>
            )}
          </div>
        </div>

        <div className="ge-ruler-wrap" aria-label="Historical imagery year scale">
          <button
            type="button"
            className="ge-step-btn"
            onClick={() => stepWaybackLayer(-1)}
            disabled={loading || totalHistorical === 0 || (isHistoricalActive && selectedIndex <= 0)}
            title="Older imagery year"
            aria-label="Older imagery year"
          >
            &#9664;
          </button>

          <div className="ge-scale-box">
            <div className="ge-thumb-callout-track">
              <div className="ge-thumb-callout" style={{ left: `${pct}%` }}>
                {activeLayer ? activeLayer.year : "Live"}
              </div>
            </div>

            <div className="ge-slider-track-wrap">
              <div className="ge-track-bg">
                <div className="ge-track-fill" style={{ width: `${pct}%` }} />
              </div>
              <input
                type="range"
                className="ge-range"
                min={0}
                max={Math.max(0, liveStop)}
                step={1}
                value={displayStop}
                disabled={loading || totalHistorical === 0}
                aria-label="Select historical imagery year"
                onChange={(e) => setPreviewStop(Number(e.currentTarget.value))}
                onPointerUp={(e) => commitStop(Number(e.currentTarget.value))}
                onKeyUp={(e) => commitStop(Number(e.currentTarget.value))}
                onBlur={() => {
                  if (previewStop !== null) commitStop(previewStop);
                }}
              />
            </div>

            {totalHistorical > 0 ? (
              <div className="ge-ticks-row" role="list">
                {layers.map((layer) => {
                  const tickPct = (layer.index / liveStop) * 100;
                  const isCurrent = displayStop === layer.index;
                  return (
                    <button
                      key={layer.identifier || layer.index}
                      type="button"
                      role="listitem"
                      className={`ge-tick${isCurrent ? " active" : ""}${layer.index % 2 === 1 ? " odd" : ""}`}
                      style={{ left: `${tickPct}%` }}
                      onClick={() => commitStop(layer.index)}
                      title={`${formatLayerDate(layer)} — Click to view ${layer.year}`}
                    >
                      <span className="ge-tick-mark" aria-hidden />
                      <span className="ge-tick-label">{layer.year}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="listitem"
                  className={`ge-tick live-tick${displayStop === liveStop ? " active" : ""}`}
                  style={{ left: "100%" }}
                  onClick={() => commitStop(liveStop)}
                  title="Current Google Satellite imagery"
                >
                  <span className="ge-tick-mark" aria-hidden />
                  <span className="ge-tick-label">Live</span>
                </button>
              </div>
            ) : (
              <div className="ge-scale-empty">
                {loading ? "Loading yearly timeline…" : "Timeline unavailable"}
              </div>
            )}
          </div>

          <button
            type="button"
            className="ge-step-btn"
            onClick={() => stepWaybackLayer(1)}
            disabled={loading || totalHistorical === 0 || !isHistoricalActive}
            title="Newer imagery year"
            aria-label="Newer imagery year"
          >
            &#9654;
          </button>
        </div>

        <div className={`ge-panel-foot${error ? " error" : ""}`}>
          {error ? (
            <span>{statusText}</span>
          ) : loading ? (
            <span>Loading available Esri Wayback imagery…</span>
          ) : (
            <span>
              {totalHistorical} yearly releases ({firstYear}&ndash;{lastYear}) &bull; Click any year or drag scale
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
