import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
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
  const draggingRef = useRef(false);
  const scaleRef = useRef<HTMLDivElement>(null);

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
  const liveStop = totalHistorical; // Topmost stop on vertical scale = Current Google Satellite
  const committedStop = selectedIndex >= 0 && selectedIndex < totalHistorical ? selectedIndex : liveStop;
  const displayStop = previewStop !== null ? previewStop : committedStop;

  const activeLayer = displayStop >= 0 && displayStop < totalHistorical ? layers[displayStop] : null;
  const committedLayer = selectedIndex >= 0 && selectedIndex < totalHistorical ? layers[selectedIndex] : null;
  const isHistoricalActive = selectedIndex >= 0 && selectedIndex < totalHistorical;
  const isPreviewHistorical = displayStop >= 0 && displayStop < totalHistorical;

  // Vertical position: top (0%) = Live (newest), bottom (100%) = layers[0] (oldest)
  const topPct = liveStop > 0 ? ((liveStop - displayStop) / liveStop) * 100 : 0;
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

  function stopFromClientY(clientY: number): number {
    const el = scaleRef.current;
    if (!el || liveStop <= 0) return committedStop;
    const rect = el.getBoundingClientRect();
    const ratio = rect.height > 0 ? Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)) : 0;
    return Math.round((1 - ratio) * liveStop);
  }

  function handleTrackPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (loading || totalHistorical === 0) return;
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPreviewStop(stopFromClientY(e.clientY));
  }

  function handleTrackPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    setPreviewStop(stopFromClientY(e.clientY));
  }

  function handleTrackPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    commitStop(stopFromClientY(e.clientY));
  }

  function handleScaleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (loading || totalHistorical === 0) return;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      commitStop(Math.min(liveStop, displayStop + 1));
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      commitStop(Math.max(0, displayStop - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      commitStop(liveStop);
    } else if (e.key === "End") {
      e.preventDefault();
      commitStop(0);
    }
  }

  // Vertical order: Live at top, then newest year down to oldest year at bottom
  const descendingLayers = [...layers].reverse();

  return (
    <div className="map-float top-left">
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
        {mapZoom !== null && <span className="ge-btn-zoom">z{mapZoom}</span>}
      </button>

      {/* Hidden engine compatibility element so legacy-engine.js status updates fire cleanly */}
      <span id="waybackStatus" hidden />

      <div id="waybackPopup" className="float-panel ge-timeline-panel ge-vertical-panel" hidden={!open}>
        <div className="ge-panel-head">
          <div className="ge-panel-title">
            <span className="ge-clock-badge" aria-hidden>🕒</span>
            <div>
              <b>Historical Imagery</b>
              <small>Esri Wayback &bull; Vertical Scale</small>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn ge-close-btn"
            aria-label="Close historical imagery"
            onClick={() => setOpen(false)}
          >
            &times;
          </button>
        </div>

        <div className="ge-readout-row">
          <div className="ge-date-readout ge-v-readout">
            <div className="ge-v-readout-top">
              <span className={`ge-year-badge${isPreviewHistorical ? " historical" : " live"}`}>
                {activeLayer ? activeLayer.year : "LIVE"}
              </span>
              {mapZoom !== null && (
                <span
                  className={`ge-zoom-pill ge-v-zoom${isOverzoomed ? " scaled" : ""}`}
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
                </span>
              )}
            </div>
            <div className="ge-date-meta">
              <b>{formatLayerDate(activeLayer)}</b>
              <small>
                {previewStop !== null
                  ? "Release to load year"
                  : isHistoricalActive
                    ? isOverzoomed
                      ? `Auto-scaled from z${nativeZoom}`
                      : "Overlay active over Satellite"
                    : "Current Google Satellite"}
              </small>
            </div>
          </div>
        </div>

        <div className="ge-v-body">
          <div className="ge-v-step-bar">
            <button
              type="button"
              className="ge-v-step-btn"
              onClick={() => stepWaybackLayer(1)}
              disabled={loading || totalHistorical === 0 || !isHistoricalActive}
              title="Newer imagery (up towards Live)"
            >
              &#9650; Newer
            </button>
            <button
              type="button"
              className={`ge-live-btn${!isHistoricalActive ? " is-live" : ""}`}
              onClick={() => selectWaybackLayer(-1)}
              disabled={!isHistoricalActive}
              title="Reset to Current Google Satellite"
            >
              <span className="ge-live-dot" aria-hidden />
              Live
            </button>
          </div>

          {totalHistorical > 0 ? (
            <div className="ge-v-scale-scroll">
              <div className="ge-v-ruler">
                <div
                  ref={scaleRef}
                  className="ge-v-track-area"
                  role="slider"
                  tabIndex={0}
                  aria-label="Vertical historical imagery year scale"
                  aria-orientation="vertical"
                  aria-valuemin={0}
                  aria-valuemax={liveStop}
                  aria-valuenow={displayStop}
                  aria-valuetext={activeLayer ? String(activeLayer.year) : "Live"}
                  onPointerDown={handleTrackPointerDown}
                  onPointerMove={handleTrackPointerMove}
                  onPointerUp={handleTrackPointerUp}
                  onPointerCancel={handleTrackPointerUp}
                  onKeyDown={handleScaleKeyDown}
                >
                  <div className="ge-v-rail">
                    <div
                      className="ge-v-rail-fill"
                      style={{ height: `${100 - topPct}%`, top: `${topPct}%` }}
                    />
                  </div>
                  <div className="ge-v-thumb" style={{ top: `${topPct}%` }} />
                </div>

                <div className="ge-v-stops" role="list">
                  <button
                    type="button"
                    role="listitem"
                    className={`ge-v-stop live-stop${displayStop === liveStop ? " active" : ""}`}
                    onClick={() => commitStop(liveStop)}
                    title="Current Google Satellite imagery"
                  >
                    <span className="ge-v-tick" aria-hidden />
                    <span className="ge-v-year">Live</span>
                    <span className="ge-v-tag">Now</span>
                  </button>

                  {descendingLayers.map((layer) => {
                    const isCurrent = displayStop === layer.index;
                    return (
                      <button
                        key={layer.identifier || layer.index}
                        type="button"
                        role="listitem"
                        className={`ge-v-stop${isCurrent ? " active" : ""}`}
                        onClick={() => commitStop(layer.index)}
                        title={`${formatLayerDate(layer)} — Click to load ${layer.year}`}
                      >
                        <span className="ge-v-tick" aria-hidden />
                        <span className="ge-v-year">{layer.year}</span>
                        {isCurrent && <span className="ge-v-tag">Selected</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="ge-scale-empty">
              {loading ? "Loading yearly timeline…" : "Timeline unavailable"}
            </div>
          )}

          <button
            type="button"
            className="ge-v-step-btn"
            onClick={() => stepWaybackLayer(-1)}
            disabled={loading || totalHistorical === 0 || (isHistoricalActive && selectedIndex <= 0)}
            title="Older imagery (down in time)"
          >
            &#9660; Older
          </button>
        </div>

        <div className={`ge-panel-foot${error ? " error" : ""}`}>
          {error ? (
            <span>{statusText}</span>
          ) : loading ? (
            <span>Loading Esri Wayback…</span>
          ) : (
            <span>{totalHistorical} years &bull; Drag track or click year</span>
          )}
        </div>
      </div>
    </div>
  );
}
