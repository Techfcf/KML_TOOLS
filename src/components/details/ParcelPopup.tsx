import { useEffect, useState } from "react";
import { isAreal, vertexRings } from "../../services/geometry";
import { runEngine } from "../../services/gisEngine";
import { SQM_PER_ACRE, SQM_PER_HA, fmt, fmtCoord, fmtLength } from "../../services/units";
import type { Geometry, LiveSnapshot } from "../../types/engine";
import { VertexTable } from "./VertexTable";

/** Small floating card on the map for the selected parcel — area + coordinates, updated live. */
export function ParcelPopup({ snap }: { snap: LiveSnapshot | null }) {
  const [hidden, setHidden] = useState(false);
  const [showCoords, setShowCoords] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedIndex = snap?.selectedIndex ?? -1;
  useEffect(() => setHidden(false), [selectedIndex]); // re-open when another parcel is picked

  const selected = snap?.selected ?? null;
  const drawing = snap?.drawing ?? null;
  if (!snap || (!selected && !drawing)) return null;

  const editing = snap.mode !== "select";
  if (hidden && !drawing) {
    return (
      <button type="button" className="popup-reopen" onClick={() => setHidden(false)}>ⓘ {selected?.name}</button>
    );
  }

  const geometry: Geometry | undefined = drawing
    ? drawing.coordinates.length >= 3
      ? { type: "Polygon", coordinates: [drawing.coordinates] }
      : { type: "LineString", coordinates: drawing.coordinates }
    : selected?.geometry;
  const areaSqM = drawing ? drawing.areaSqM : selected!.areaSqM;
  const lengthM = drawing ? drawing.lengthM : selected!.lengthM;
  const areal = isAreal(geometry);
  const rings = vertexRings(geometry);
  const vertexCount = rings.reduce((n, r) => n + r.vertices.length, 0);

  const copyCsv = () => {
    const lines = ["ring,vertex,latitude,longitude"];
    rings.forEach((r) => r.vertices.forEach(([lng, lat], i) => lines.push(`${r.label},${i + 1},${fmtCoord(lat)},${fmtCoord(lng)}`)));
    navigator.clipboard?.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="parcel-popup" role="dialog" aria-label="Parcel information">
      <header className="popup-head">
        <div className="popup-title">
          <b>{drawing ? "New shape" : selected!.name}</b>
          <small>{geometry?.type}{editing && <span className="live-badge"> ● LIVE</span>}</small>
        </div>
        {!drawing && <button type="button" className="icon-btn" aria-label="Close" onClick={() => setHidden(true)}>×</button>}
      </header>

      {areal ? (
        <>
          <div className="popup-area"><span>{fmt(areaSqM / SQM_PER_HA, 4)}</span> ha</div>
          <div className="popup-units">
            <span>{fmt(areaSqM, 2)} m²</span>
            <span>{fmt(areaSqM / SQM_PER_ACRE, 4)} acres</span>
            <span>Perimeter {fmtLength(lengthM)}</span>
          </div>
        </>
      ) : (
        <div className="popup-area"><span>{fmtLength(lengthM)}</span> length</div>
      )}

      {!editing && !drawing && (
        <div className="popup-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => runEngine("activateEdit")}>✎ Edit</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => runEngine("zoomSelected")}>🔍 Zoom</button>
        </div>
      )}

      <button type="button" className="popup-coords-toggle" onClick={() => setShowCoords((s) => !s)} aria-expanded={showCoords}>
        {showCoords ? "▾" : "▸"} Coordinates ({vertexCount})
      </button>
      {showCoords && (
        <div className="popup-coords">
          <VertexTable rings={rings} featureKey={drawing ? "drawing" : `f${selectedIndex}`} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={copyCsv}>{copied ? "✓ Copied" : "Copy CSV"}</button>
        </div>
      )}
      <p className="formula-note">Google Earth area · sphere R = 6,378,137 m</p>
    </div>
  );
}
