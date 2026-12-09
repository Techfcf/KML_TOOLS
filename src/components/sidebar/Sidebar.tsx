import { useEffect, useMemo, useRef, useState } from "react";
import { runEngine, setParcelVisible, setParcelsVisible } from "../../services/gisEngine";
import { APPROVAL_LABELS, getApprovalStatus, parcelInfo } from "../../services/parcelInfo";
import { startUpload } from "../../services/upload";
import { SQM_PER_HA, fmt } from "../../services/units";
import type { ApprovalStatus, LiveSnapshot } from "../../types/engine";

interface Props {
  snap: LiveSnapshot | null;
  open: boolean;
  onToggle: () => void;
  onOpenBucket: () => void;
}

type StatusFilter = "all" | ApprovalStatus;

const STATUS_GROUPS: { key: ApprovalStatus; label: string; icon: string }[] = [
  { key: "pending", label: "Pending", icon: "⏳" },
  { key: "approved", label: "Approved", icon: "✅" },
  { key: "not_approved", label: "Not Approved", icon: "❌" },
];

/** Left sidebar: check boxes control which parcel boundaries appear on the map. */
export function Sidebar({ snap, open, onToggle, onOpenBucket }: Props) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expanded, setExpanded] = useState<Record<ApprovalStatus, boolean>>({
    pending: true,
    approved: true,
    not_approved: true,
  });
  const listRef = useRef<HTMLDivElement>(null);
  const features = snap?.features ?? [];
  const selectedIndex = snap?.selectedIndex ?? -1;
  const busy = !!snap && snap.mode !== "select";

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return features;
    return features.filter((f) => {
      const { parcelId, farmerName } = parcelInfo(f.attributes, f.featureId);
      return [f.name, parcelId, farmerName].some((v) => v.toLowerCase().includes(q));
    });
  }, [features, query]);

  const grouped = useMemo(() => {
    const buckets: Record<ApprovalStatus, typeof features> = {
      pending: [],
      approved: [],
      not_approved: [],
    };
    for (const f of searched) {
      buckets[getApprovalStatus(f.attributes)].push(f);
    }
    return buckets;
  }, [searched]);

  const totalCounts = useMemo(() => {
    const counts: Record<ApprovalStatus, number> = {
      pending: 0,
      approved: 0,
      not_approved: 0,
    };
    for (const f of features) {
      counts[getApprovalStatus(f.attributes)]++;
    }
    return counts;
  }, [features]);

  const visibleCount = useMemo(
    () => features.filter((f) => !!f.visible).length,
    [features]
  );

  // Keep the selected parcel visible in the list and expand its section.
  useEffect(() => {
    if (selectedIndex >= 0 && features[selectedIndex]) {
      const st = getApprovalStatus(features[selectedIndex].attributes);
      setExpanded((prev) => (prev[st] ? prev : { ...prev, [st]: true }));
    }
    listRef.current?.querySelector(".parcel-row.selected")?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, open, features]);

  if (!open) {
    return (
      <button type="button" className="sidebar-reopen" onClick={onToggle} title="Show parcel list">
        ☰<span>Parcels{features.length ? ` (${visibleCount}/${features.length})` : ""}</span>
      </button>
    );
  }

  const visibleGroups =
    statusFilter === "all"
      ? STATUS_GROUPS
      : STATUS_GROUPS.filter((g) => g.key === statusFilter);

  const toggleGroup = (key: ApprovalStatus) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const targetFeatures = statusFilter === "all" ? searched : grouped[statusFilter];
  const allShownChecked =
    targetFeatures.length > 0 && targetFeatures.every((f) => !!f.visible);

  return (
    <aside className="sidebar" aria-label="Parcel list">
      <header className="sidebar-head">
        <h2>
          Parcels <span className="pill">{visibleCount}/{features.length} shown</span>
        </h2>
        <button type="button" className="icon-btn" onClick={onToggle} title="Hide list" aria-label="Hide parcel list">‹</button>
      </header>

      {features.length === 0 ? (
        <div className="sidebar-empty">
          <p>No parcels loaded yet.</p>
          <div className="sidebar-empty-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={onOpenBucket}>☁️ Open from Bucket</button>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => startUpload("replace")}>📂 Upload Local KML</button>
          </div>
        </div>
      ) : (
        <>
          <div className="sidebar-controls">
            <label className="sidebar-filter-label">
              <span>Filter Status</span>
              <select
                className="sidebar-status-filter"
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value as StatusFilter;
                  setStatusFilter(val);
                  if (val !== "all") {
                    setExpanded((prev) => ({ ...prev, [val]: true }));
                  }
                }}
              >
                <option value="all">All Statuses ({features.length})</option>
                <option value="pending">Pending ({totalCounts.pending})</option>
                <option value="approved">Approved ({totalCounts.approved})</option>
                <option value="not_approved">Not Approved ({totalCounts.not_approved})</option>
              </select>
            </label>

            {features.length > 6 && (
              <input
                className="sidebar-search"
                type="search"
                placeholder="Search name, parcel ID, farmer…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}

            <div className="sidebar-visibility-bar">
              <label className="check-all-label">
                <input
                  type="checkbox"
                  className="parcel-select-check"
                  checked={allShownChecked}
                  disabled={busy || targetFeatures.length === 0}
                  onChange={() =>
                    setParcelsVisible(
                      targetFeatures.map((f) => f.index),
                      !allShownChecked
                    )
                  }
                />
                <span>{allShownChecked ? "Hide all boundaries" : "Show all boundaries"}</span>
              </label>
              {visibleCount > 0 && (
                <button
                  type="button"
                  className="btn-link-clear"
                  disabled={busy}
                  onClick={() => setParcelsVisible(features.map((f) => f.index), false)}
                >
                  Clear map
                </button>
              )}
            </div>
          </div>

          {busy && <div className="sidebar-note">Finish or cancel the current tool to change parcel.</div>}

          <div className="parcel-list" ref={listRef} role="listbox" aria-label="Parcels">
            {visibleGroups.map((group) => {
              const items = grouped[group.key];
              const isOpen = statusFilter !== "all" || expanded[group.key];
              const groupAllChecked = items.length > 0 && items.every((f) => !!f.visible);
              return (
                <section className={`status-group status-group-${group.key}`} key={group.key}>
                  <div className="status-group-head">
                    <input
                      type="checkbox"
                      className="parcel-select-check"
                      checked={groupAllChecked}
                      disabled={busy || items.length === 0}
                      onChange={() =>
                        setParcelsVisible(
                          items.map((f) => f.index),
                          !groupAllChecked
                        )
                      }
                      aria-label={`Show or hide all ${group.label} parcels on map`}
                      title={groupAllChecked ? `Hide all ${group.label} boundaries` : `Show all ${group.label} boundaries`}
                    />
                    <button
                      type="button"
                      className="status-group-toggle"
                      aria-expanded={isOpen}
                      onClick={() => toggleGroup(group.key)}
                    >
                      <span className="status-group-title">
                        <span aria-hidden>{isOpen ? "▾" : "▸"}</span>
                        <span>{group.icon} {group.label}</span>
                      </span>
                      <span className={`status-count count-${group.key}`}>{items.length}</span>
                    </button>
                  </div>

                  {isOpen && (
                    <div className="status-group-items">
                      {items.length === 0 ? (
                        <div className="status-group-empty">No {APPROVAL_LABELS[group.key].toLowerCase()} parcels.</div>
                      ) : (
                        items.map((f) => {
                          const { farmerName } = parcelInfo(f.attributes, f.featureId);
                          const isChecked = !!f.visible;
                          const isSelected = f.index === selectedIndex;
                          const rowDisabled = busy && !isSelected;
                          return (
                            <div
                              key={f.index}
                              role="option"
                              aria-selected={isSelected}
                              className={`parcel-row ${isSelected ? "selected" : ""}${isChecked && !isSelected ? " visible-on-map" : ""}${rowDisabled ? " disabled" : ""}`}
                            >
                              <input
                                type="checkbox"
                                className="parcel-select-check"
                                checked={isChecked}
                                disabled={rowDisabled}
                                onChange={() => setParcelVisible(f.index, !isChecked, !isChecked)}
                                aria-label={isChecked ? `Hide ${f.name} boundary` : `Show and zoom to ${f.name}`}
                                title={isChecked ? "Uncheck to hide boundary from map" : "Check to show and zoom to parcel on map"}
                              />
                              <button
                                type="button"
                                className="parcel-row-btn"
                                disabled={rowDisabled}
                                onClick={() => runEngine("selectPolygon", f.index)}
                                title={`Show, highlight, and zoom to ${f.name}`}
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
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <footer className="sidebar-foot sidebar-foot-stacked">
            <div className="sidebar-foot-counts">
              <span>⏳ {totalCounts.pending}</span>
              <span>✅ {totalCounts.approved}</span>
              <span>❌ {totalCounts.not_approved}</span>
            </div>
            <b>Total {fmt((snap?.totalAreaSqM ?? 0) / SQM_PER_HA, 4)} ha</b>
          </footer>
        </>
      )}
    </aside>
  );
}
