import { useCallback, useEffect, useMemo, useState } from "react";
import { deleteProjectKml, fetchProjectKmlContent, fetchProjectKmls } from "../../services/api";
import { loadKmlText } from "../../services/gisEngine";
import type { AuthUser, BucketKmlFile, ProjectInfo } from "../../types/auth";

interface Props {
  project: ProjectInfo | null;
  user: AuthUser;
  hasExistingData: boolean;
  onLoaded: (fileName: string) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function BucketFilesModal({ project, user, hasExistingData, onLoaded, onClose }: Props) {
  const [files, setFiles] = useState<BucketKmlFile[]>([]);
  const [folderPath, setFolderPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const loadList = useCallback(async () => {
    if (!project) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetchProjectKmls(project.project_code);
      setFiles(res.files || []);
      setFolderPath(res.folderPath || `kml_data/${project.project_code}/`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bucket KML files.");
    } finally {
      setLoading(false);
    }
  }, [project]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.savedBy || "").toLowerCase().includes(q)
    );
  }, [files, search]);

  async function handleOpen(file: BucketKmlFile, mode: "replace" | "add") {
    if (!project) return;
    setBusyPath(file.gcsPath);
    setError("");
    try {
      const res = await fetchProjectKmlContent(project.project_code, file.gcsPath);
      loadKmlText(res.kmlContent, file.name, mode);
      onLoaded(file.name);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open KML file.");
    } finally {
      setBusyPath(null);
    }
  }

  async function handleDelete(file: BucketKmlFile) {
    if (!project) return;
    if (!window.confirm(`Delete '${file.name}' from ${project.project_code} bucket folder?`)) return;
    setBusyPath(file.gcsPath);
    setError("");
    try {
      await deleteProjectKml(project.project_code, file.gcsPath);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete KML file.");
    } finally {
      setBusyPath(null);
    }
  }

  const canDelete = user.permission === "edit";

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="bucket-modal-title">
      <div className="modal bucket-modal">
        <header className="modal-head">
          <div>
            <h2 id="bucket-modal-title">
              ☁️ Project Bucket KMLs {project ? `— ${project.project_code}` : ""}
            </h2>
            {project && (
              <small className="modal-sub">
                {project.project_name} · Folder: <code>{folderPath || `kml_data/${project.project_code}/`}</code>
              </small>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="modal-body">
          {!project ? (
            <div className="alert alert-error">
              No project is assigned to your account. Contact an administrator to get project access.
            </div>
          ) : (
            <>
              <div className="bucket-toolbar">
                <input
                  type="search"
                  className="bucket-search"
                  placeholder="Search KML filename or saved by…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={loadList} disabled={loading}>
                  {loading ? "Refreshing…" : "↻ Refresh"}
                </button>
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              {loading && files.length === 0 ? (
                <div className="bucket-empty">Loading KML files from bucket…</div>
              ) : filtered.length === 0 ? (
                <div className="bucket-empty">
                  {files.length === 0
                    ? `No KML files saved yet in ${project.project_code}. Upload a local KML and click Save KML to store it here.`
                    : `No KML files match "${search}".`}
                </div>
              ) : (
                <div className="bucket-list">
                  {filtered.map((file) => {
                    const busy = busyPath === file.gcsPath;
                    return (
                      <div className="bucket-row" key={file.gcsPath}>
                        <div className="bucket-row-info">
                          <b title={file.gcsPath}>{file.name}</b>
                          <small>
                            {formatBytes(file.size)}
                            {file.featureCount !== null ? ` · ${file.featureCount} parcel(s)` : ""}
                            {file.updated ? ` · ${formatDate(file.updated)}` : ""}
                            {file.savedBy ? ` · by ${file.savedBy}` : ""}
                          </small>
                          {(file.approvedCount !== null || file.notApprovedCount !== null || file.pendingCount !== null) && (
                            <div className="bucket-status-pills">
                              <span className="bsp bsp-approved">✅ {file.approvedCount ?? 0} Approved</span>
                              <span className="bsp bsp-not-approved">❌ {file.notApprovedCount ?? 0} Not Approved</span>
                              <span className="bsp bsp-pending">⏳ {file.pendingCount ?? 0} Pending</span>
                            </div>
                          )}
                        </div>
                        <div className="bucket-row-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => handleOpen(file, "replace")}
                          >
                            {busy ? "Loading…" : "Open"}
                          </button>
                          {hasExistingData && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => handleOpen(file, "add")}
                              title="Append parcels onto current map"
                            >
                              + Add
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="btn btn-ghost danger btn-sm"
                              disabled={busy}
                              onClick={() => handleDelete(file)}
                              title="Delete from bucket"
                            >
                              🗑
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <footer className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}
