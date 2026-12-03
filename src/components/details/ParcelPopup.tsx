import { useEffect, useState } from "react";
import { isAreal } from "../../services/geometry";
import { parcelInfo } from "../../services/parcelInfo";
import { SQM_PER_HA, fmt, fmtLength } from "../../services/units";
import type { LiveSnapshot } from "../../types/engine";

/**
 * Small see-through card on the map for identifying the selected parcel:
 * name, Parcel ID, Farmer name and area (updates live while editing).
 */
export function ParcelPopup({ snap }: { snap: LiveSnapshot | null }) {
  const [hidden, setHidden] = useState(false);
  const selectedIndex = snap?.selectedIndex ?? -1;
  useEffect(() => setHidden(false), [selectedIndex]); // re-open when another parcel is picked

  const selected = snap?.selected ?? null;
  const drawing = snap?.drawing ?? null;
  if (!snap || (!selected && !drawing)) return null;
  const editing = snap.mode !== "select";

  // While drawing a new shape: only its live area.
  if (drawing) {
    return (
      <div className="parcel-popup" role="status">
        <div className="popup-title"><b>New shape</b><span className="live-badge">● LIVE</span></div>
        {drawing.coordinates.length >= 3
          ? <div className="popup-area"><span>{fmt(drawing.areaSqM / SQM_PER_HA, 4)}</span> ha</div>
          : <div className="popup-area"><span>{fmtLength(drawing.lengthM)}</span></div>}
      </div>
    );
  }

  const feature = snap.features[selectedIndex];
  const { parcelId, farmerName } = parcelInfo(feature?.attributes ?? {}, feature?.featureId ?? "");

  if (hidden) {
    return <button type="button" className="popup-reopen" onClick={() => setHidden(false)}>ⓘ {selected!.name}</button>;
  }

  return (
    <div className="parcel-popup" role="dialog" aria-label="Parcel information">
      <header className="popup-head">
        <div className="popup-title">
          <b title={selected!.name}>{selected!.name}</b>
          {editing && <span className="live-badge">● LIVE</span>}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={() => setHidden(true)}>×</button>
      </header>
      <dl className="popup-info">
        <div><dt>Parcel ID</dt><dd>{parcelId || "—"}</dd></div>
        <div><dt>Farmer name</dt><dd>{farmerName || "—"}</dd></div>
        <div>
          <dt>Area</dt>
          <dd className="popup-area-dd">
            {isAreal(selected!.geometry) ? `${fmt(selected!.areaSqM / SQM_PER_HA, 4)} ha` : fmtLength(selected!.lengthM)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
