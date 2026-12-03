import { useEffect, useMemo, useRef, useState } from "react";
import { runEngine } from "../../services/gisEngine";
import { parcelInfo } from "../../services/parcelInfo";
import { startUpload } from "../../services/upload";
import { SQM_PER_HA, fmt } from "../../services/units";
import type { LiveSnapshot } from "../../types/engine";

interface Props {
  snap: LiveSnapshot | null;
  open: boolean;
  onToggle: () => void;
}

/** Simple left sidebar: list of parcels from the KML. Click one to select, highlight and zoom. */
export function Sidebar({ snap, open, onToggle }: Props) {
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const features = snap?.features ?? [];
  const selectedIndex = snap?.selectedIndex ?? -1;
  const busy = !!snap && snap.mode !== "select"; // engine refuses selection during an operation

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return features;
    // Search by parcel name, Parcel ID or farmer name.
    return features.filter((f) => {
      const { parcelId, farmerName } = parcelInfo(f.attributes, f.featureId);
      return [f.name, parcelId, farmerName].some((v) => v.toLowerCase().includes(q));
    });
  }, [features, query]);

  // Keep the selected parcel visible in the list (e.g. when picked on the map).
  useEffect(() => {
    listRef.current?.querySelector(".parcel-row.selected")?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, open]);

  if (!open) {
    return (
      <button type="button" className="sidebar-reopen" onClick={onToggle} title="Show parcel list">
        ☰<span>Parcels{features.length ? ` (${features.length})` : ""}</span>
      </button>
    );
  }

  const editedCount = features.filter((f) => f.edited).length;

  return (
    <aside className="sidebar" aria-label="Parcel list">
      <header className="sidebar-head">
        <h2>Parcels <span className="pill">{features.length}</span></h2>
        <button type="button" className="icon-btn" onClick={onToggle} title="Hide list" aria-label="Hide parcel list">‹</button>
      </header>

      {features.length === 0 ? (
        <div className="sidebar-empty">
          <p>No parcels loaded yet.</p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => startUpload("replace")}>📂 Upload KML</button>
        </div>
      ) : (
        <>
          {features.length > 6 && (
            <input
              className="sidebar-search"
              type="search"
              placeholder="Search name, parcel ID, farmer…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {busy && <div className="sidebar-note">Finish or cancel the current tool to change parcel.</div>}
          <div className="parcel-list" ref={listRef} role="listbox" aria-label="Parcels">
            {shown.map((f) => {
              const { farmerName } = parcelInfo(f.attributes, f.featureId);
              return (
              <button
                key={f.index}
                type="button"
                role="option"
                aria-selected={f.index === selectedIndex}
                className={`parcel-row ${f.index === selectedIndex ? "selected" : ""}`}
                disabled={busy && f.index !== selectedIndex}
                onClick={() => f.index !== selectedIndex && runEngine("selectPolygon", f.index)}
                title={`Select and zoom to ${f.name}`}
              >
                <span className="parcel-no">{f.index + 1}</span>
                <span className="parcel-name">
                  <span className="parcel-name-text">{f.name}</span>
                  {farmerName && <span className="parcel-farmer">👤 {farmerName}</span>}
                  {f.edited && <span className="edited-dot">edited</span>}
                </span>
                <span className="parcel-area">
                  {f.type === "Polygon" || f.type === "MultiPolygon" ? `${fmt(f.areaSqM / SQM_PER_HA, 4)} ha` : f.type}
                </span>
              </button>
              );
            })}
            {shown.length === 0 && <div className="sidebar-note">No parcel matches “{query}”.</div>}
          </div>
          <footer className="sidebar-foot">
            <span>{editedCount} edited</span>
            <b>Total {fmt((snap?.totalAreaSqM ?? 0) / SQM_PER_HA, 4)} ha</b>
          </footer>
        </>
      )}
    </aside>
  );
}
