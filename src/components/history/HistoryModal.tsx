import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchHistory } from "../../services/api";
import type { AuthUser, HistoryEntry, ProjectInfo } from "../../types/auth";

interface Props {
  user: AuthUser;
  projects: ProjectInfo[];
  selectedProjectCode: string;
  recentEntries: HistoryEntry[];
  onClose: () => void;
}

const ACTION_LABELS: Record<string, { label: string; tone: string }> = {
  edit: { label: "Edited", tone: "edit" },
  draw: { label: "Drew Polygon", tone: "edit" },
  draw_line: { label: "Drew Polyline", tone: "edit" },
  draw_point: { label: "Added Point", tone: "edit" },
  clip: { label: "Clipped", tone: "edit" },
  split: { label: "Split", tone: "edit" },
  merge: { label: "Merged", tone: "edit" },
  polyline_to_polygon: { label: "Polyline → Polygon", tone: "edit" },
  delete_parcel: { label: "Deleted Parcel", tone: "danger" },
  undo: { label: "Undo", tone: "muted" },
  redo: { label: "Redo", tone: "muted" },
  status_change: { label: "Status Change", tone: "status" },
  kml_open: { label: "Opened KML", tone: "file" },
  kml_save: { label: "Saved KML", tone: "save" },
  kml_delete: { label: "Deleted KML", tone: "danger" },
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function HistoryModal({
  user,
  projects,
  selectedProjectCode,
  recentEntries,
  onClose,
}: Props) {
  const isManager = user.role === "admin" || user.role === "project_manager";
  const [entries, setEntries] = useState<HistoryEntry[]>(recentEntries);
  const [projectFilter, setProjectFilter] = useState<string>(selectedProjectCode || "");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchHistory({
        projectCode: projectFilter || undefined,
        scope,
        limit: 200,
      });
      setEntries(res.entries || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load edit history.");
    } finally {
      setLoading(false);
    }
  }, [projectFilter, scope]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (actionFilter === "edits") {
        if (!["edit", "draw", "draw_line", "draw_point", "clip", "split", "merge", "polyline_to_polygon", "delete_parcel", "undo", "redo"].includes(item.action_type)) {
          return false;
        }
      } else if (actionFilter === "status") {
        if (item.action_type !== "status_change") return false;
      } else if (actionFilter === "files") {
        if (!["kml_open", "kml_save", "kml_delete"].includes(item.action_type)) return false;
      }

      if (!q) return true;
      return [
        item.parcel_name,
        item.parcel_id,
        item.file_name,
        item.details,
        item.user_email,
        item.project_code,
        item.before_value,
        item.after_value,
      ].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [entries, actionFilter, search]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="history-modal-title">
      <div className="modal history-modal">
        <header className="modal-head">
          <div>
            <h2 id="history-modal-title">📜 Edit History</h2>
            <small className="modal-sub">
              Logged in as <b>{user.email}</b> ({user.role})
            </small>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="modal-body">
          <div className="history-toolbar">
            <input
              type="search"
              className="bucket-search"
              placeholder="Search parcel, file, details…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="history-select"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              aria-label="Filter action type"
            >
              <option value="all">All Actions</option>
              <option value="edits">Geometry Edits</option>
              <option value="status">Status Changes</option>
              <option value="files">KML Open / Save</option>
            </select>
            <select
              className="history-select"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filter by project"
            >
              <option value="">All My Projects</option>
              {projects.map((p) => (
                <option key={p.project_code} value={p.project_code}>
                  {p.project_code} — {p.project_name}
                </option>
              ))}
            </select>
            {isManager && (
              <select
                className="history-select"
                value={scope}
                onChange={(e) => setScope(e.target.value as "mine" | "all")}
                aria-label="User scope"
              >
                <option value="mine">My Edits Only</option>
                <option value="all">All Users</option>
              </select>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadHistory} disabled={loading}>
              {loading ? "Loading…" : "↻ Refresh"}
            </button>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          {loading && entries.length === 0 ? (
            <div className="bucket-empty">Loading edit history…</div>
          ) : filtered.length === 0 ? (
            <div className="bucket-empty">
              No edit history recorded yet for this selection. Edit a parcel, change its approval status, or save a KML to see activity here.
            </div>
          ) : (
            <div className="history-list">
              {filtered.map((item) => {
                const badge = ACTION_LABELS[item.action_type] || {
                  label: item.action_type,
                  tone: "muted",
                };
                return (
                  <div className="history-row" key={item.id}>
                    <div className="history-row-top">
                      <span className={`history-badge tone-${badge.tone}`}>{badge.label}</span>
                      {item.project_code && <span className="history-proj">{item.project_code}</span>}
                      {item.parcel_name && <b className="history-parcel">{item.parcel_name}</b>}
                      {item.parcel_id && <span className="history-pid">ID: {item.parcel_id}</span>}
                      <span className="history-time">{formatDate(item.created_at)}</span>
                    </div>
                    {item.details && <div className="history-details">{item.details}</div>}
                    <div className="history-row-meta">
                      {(item.before_value || item.after_value) && (
                        <span className="history-diff">
                          {item.before_value || "—"} → <b>{item.after_value || "—"}</b>
                        </span>
                      )}
                      {item.file_name && <span>📄 {item.file_name}</span>}
                      <span>👤 {item.user_email}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <footer className="modal-foot history-foot">
          <span className="history-count-note">Showing {filtered.length} record(s)</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}
