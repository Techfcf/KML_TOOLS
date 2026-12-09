import { useState, type FormEvent } from "react";
import { saveProjectKml } from "../../services/api";
import { exportKmlString, runEngine } from "../../services/gisEngine";
import type { ProjectInfo } from "../../types/auth";

interface Props {
  project: ProjectInfo | null;
  defaultFileName: string;
  onSavedToBucket: (fileName: string, gcsPath: string) => void;
  onLocalDownloaded: () => void;
  onClose: () => void;
}

function buildDefaultFilename(projectCode?: string, existingName?: string): string {
  if (existingName && existingName.trim()) {
    const clean = existingName.split(/[/\\]/).pop()?.trim() || "";
    if (clean) return clean.toLowerCase().endsWith(".kml") ? clean : `${clean}.kml`;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${projectCode || "Updated"}_KML_${stamp}.kml`;
}

export function SaveKmlModal({
  project,
  defaultFileName,
  onSavedToBucket,
  onLocalDownloaded,
  onClose,
}: Props) {
  const [fileName, setFileName] = useState(() =>
    buildDefaultFilename(project?.project_code, defaultFileName)
  );
  const [overwrite, setOverwrite] = useState(true);
  const [alsoDownload, setAlsoDownload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  async function handleSaveBucket(e: FormEvent) {
    e.preventDefault();
    if (!project) {
      setError("No project assigned to your account.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccessMsg("");

    try {
      const { kml, exportedCount } = exportKmlString();
      const res = await saveProjectKml({
        projectCode: project.project_code,
        fileName: fileName.trim() || buildDefaultFilename(project.project_code),
        kmlContent: kml,
        overwrite,
        featureCount: exportedCount,
      });

      if (alsoDownload) {
        runEngine("downloadKML");
      }

      const s = res.statusSummary;
      const countsText = s
        ? ` (Approved: ${s.approvedCount} · Not Approved: ${s.notApprovedCount} · Pending: ${s.pendingCount})`
        : "";
      setSuccessMsg(`Saved to bucket: ${res.gcsPath}${countsText}`);
      onSavedToBucket(res.fileName, res.gcsPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save KML to bucket.");
    } finally {
      setSaving(false);
    }
  }

  function handleLocalOnly() {
    runEngine("downloadKML");
    onLocalDownloaded();
    onClose();
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="save-modal-title">
      <div className="modal save-modal">
        <header className="modal-head">
          <h2 id="save-modal-title">💾 Save KML</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        <form onSubmit={handleSaveBucket}>
          <div className="modal-body modal-form">
            {project ? (
              <div className="save-project-box">
                <div>
                  <small>Target Project</small>
                  <b>{project.project_code} — {project.project_name}</b>
                </div>
                <div>
                  <small>Bucket Folder</small>
                  <code>kml_data/{project.project_code}/</code>
                </div>
              </div>
            ) : (
              <div className="alert alert-error">
                No project assigned to your account. You can still download a local KML copy below.
              </div>
            )}

            {error && <div className="alert alert-error">{error}</div>}
            {successMsg && <div className="alert alert-success">{successMsg}</div>}

            <label className="field">
              <span>KML File Name</span>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="parcel_updated.kml"
                disabled={saving || !project}
              />
            </label>

            <label className="check-field">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                disabled={saving || !project}
              />
              <span>Overwrite if file with the same name already exists in this project folder</span>
            </label>

            <label className="check-field">
              <input
                type="checkbox"
                checked={alsoDownload}
                onChange={(e) => setAlsoDownload(e.target.checked)}
                disabled={saving}
              />
              <span>Also download a local <code>.kml</code> copy to my computer</span>
            </label>
          </div>

          <footer className="modal-foot save-modal-foot">
            <button type="button" className="btn btn-ghost" onClick={handleLocalOnly} disabled={saving}>
              💾 Download Local Only
            </button>
            <div className="save-modal-right">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving || !project}>
                {saving ? "Saving to Bucket…" : "☁️ Save to Project Bucket"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
