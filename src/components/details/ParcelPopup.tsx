import { useEffect, useState } from "react";
import { saveProjectKml } from "../../services/api";
import { isAreal } from "../../services/geometry";
import { exportKmlString, setParcelApprovalStatus } from "../../services/gisEngine";
import { APPROVAL_LABELS, getApprovalStatus, parcelInfo } from "../../services/parcelInfo";
import { SQM_PER_HA, fmt, fmtLength } from "../../services/units";
import type { ProjectInfo } from "../../types/auth";
import type { ApprovalStatus, LiveSnapshot } from "../../types/engine";

interface Props {
  snap: LiveSnapshot | null;
  hasData: boolean;
  project: ProjectInfo | null;
  activeFileName: string;
  onOpenSaveModal: () => void;
  onSavedToSameFile: (fileName: string) => void;
}

/**
 * Small see-through card on the map for the selected parcel:
 * name, Parcel ID, Farmer name, live area, status dropdown, and quick save back into the same KML file.
 */
export function ParcelPopup({
  snap,
  hasData,
  project,
  activeFileName,
  onOpenSaveModal,
  onSavedToSameFile,
}: Props) {
  const [hidden, setHidden] = useState(false);
  const selectedIndex = snap?.selectedIndex ?? -1;
  const feature = selectedIndex >= 0 ? snap?.features[selectedIndex] : undefined;
  const engineStatus = getApprovalStatus(feature?.attributes);
  const [status, setStatus] = useState<ApprovalStatus>(engineStatus);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setHidden(false);
    setSaveFeedback(null);
  }, [selectedIndex]);

  useEffect(() => {
    setStatus(engineStatus);
  }, [engineStatus, selectedIndex]);

  const selected = snap?.selected ?? null;
  const drawing = snap?.drawing ?? null;
  if (!snap || (!selected && !drawing)) return null;
  const editing = snap.mode !== "select";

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

  const { parcelId, farmerName } = parcelInfo(feature?.attributes ?? {}, feature?.featureId ?? "");

  if (hidden) {
    return <button type="button" className="popup-reopen" onClick={() => setHidden(false)}>ⓘ {selected!.name}</button>;
  }

  function handleStatusChange(next: ApprovalStatus) {
    if (next === status) return;
    const prevLabel = APPROVAL_LABELS[status];
    const nextLabel = APPROVAL_LABELS[next];
    setStatus(next);
    setSaveFeedback(null);
    setParcelApprovalStatus(selectedIndex, next);
    window.dispatchEvent(
      new CustomEvent("gis:history", {
        detail: {
          actionType: "status_change",
          parcelName: selected!.name,
          parcelId,
          beforeValue: prevLabel,
          afterValue: nextLabel,
          details: `Updated status of ${selected!.name}: ${prevLabel} → ${nextLabel}`,
        },
      })
    );
  }

  async function handleSaveIntoKml() {
    if (!project || !activeFileName.trim()) {
      onOpenSaveModal();
      return;
    }

    setSaving(true);
    setSaveFeedback(null);
    try {
      const { kml, exportedCount } = exportKmlString();
      const res = await saveProjectKml({
        projectCode: project.project_code,
        fileName: activeFileName,
        kmlContent: kml,
        overwrite: true,
        featureCount: exportedCount,
        parcelName: selected!.name,
        parcelId: parcelId || undefined,
      });

      const s = res.statusSummary;
      const summaryText = s
        ? ` (✅ ${s.approvedCount} · ❌ ${s.notApprovedCount} · ⏳ ${s.pendingCount})`
        : "";
      setSaveFeedback({
        tone: "ok",
        text: `Saved in ${res.fileName}${summaryText}`,
      });
      onSavedToSameFile(res.fileName);
    } catch (err) {
      setSaveFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save KML.",
      });
    } finally {
      setSaving(false);
    }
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
        <div>
          <dt>Status</dt>
          <dd>
            <select
              className={`popup-status-select status-${status}`}
              aria-label="Parcel approval status"
              value={status}
              disabled={saving}
              onChange={(e) => handleStatusChange(e.target.value as ApprovalStatus)}
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="not_approved">Not Approved</option>
            </select>
          </dd>
        </div>
      </dl>
      {saveFeedback && (
        <div className={`popup-feedback ${saveFeedback.tone}`} role="status">
          {saveFeedback.text}
        </div>
      )}
      <div className="popup-actions">
        <button
          type="button"
          className="btn btn-save-popup btn-sm"
          disabled={!hasData || editing || saving}
          onClick={handleSaveIntoKml}
          title={
            editing
              ? "Finish or cancel current edit before saving"
              : activeFileName && project
                ? `Save all parcels & statuses into ${activeFileName} in ${project.project_code} bucket`
                : "Save KML to project bucket or download locally"
          }
        >
          {saving ? "Saving KML…" : "💾 Save KML"}
        </button>
      </div>
    </div>
  );
}
