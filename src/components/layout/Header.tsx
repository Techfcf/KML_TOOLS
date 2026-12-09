import { APP } from "../../config/app.config";
import type { AuthUser, ProjectInfo } from "../../types/auth";

interface Props {
  onHelp: () => void;
  onHistory: () => void;
  historyCount: number;
  user: AuthUser;
  projects: ProjectInfo[];
  selectedProjectCode: string;
  onSelectProject: (code: string) => void;
  onLogout: () => void;
}

/** Two-tier portal header: thin department strip + main title bar with project & user session. */
export function Header({
  onHelp,
  onHistory,
  historyCount,
  user,
  projects,
  selectedProjectCode,
  onSelectProject,
  onLogout,
}: Props) {
  return (
    <header className="site-header">
      <div className="utility-bar">
        <span>{APP.department}</span>
        <span className="utility-links">
          <button type="button" onClick={onHelp}>Help</button>
          <span aria-hidden>|</span>
          <span>Version {APP.version}</span>
        </span>
      </div>
      <div className="brand-bar">
        <div className="brand">
          <svg className="brand-logo" viewBox="0 0 40 40" aria-hidden>
            <rect width="40" height="40" rx="9" fill="currentColor" />
            <path d="M9 29 L15 11 L27 14 L31 26 Z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
            <circle cx="9" cy="29" r="2.6" fill="#ffc94d" /><circle cx="15" cy="11" r="2.6" fill="#ffc94d" />
            <circle cx="27" cy="14" r="2.6" fill="#ffc94d" /><circle cx="31" cy="26" r="2.6" fill="#ffc94d" />
          </svg>
          <div>
            <h1>{APP.name}</h1>
            <p>{APP.tagline}</p>
          </div>
        </div>

        <div className="header-session">
          <div className="project-picker">
            <label htmlFor="activeProjectSelect">Project:</label>
            {projects.length === 0 ? (
              <span className="project-badge none">No project assigned</span>
            ) : projects.length === 1 ? (
              <span className="project-badge" title={`Bucket folder: kml_data/${projects[0].project_code}/`}>
                {projects[0].project_code} — {projects[0].project_name}
              </span>
            ) : (
              <select
                id="activeProjectSelect"
                className="project-select"
                value={selectedProjectCode}
                onChange={(e) => onSelectProject(e.target.value)}
                title="Switch active project bucket folder"
              >
                {projects.map((p) => (
                  <option key={p.project_code} value={p.project_code}>
                    {p.project_code} — {p.project_name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="user-chip" title={`Role: ${user.role} | Permission: ${user.permission}`}>
            <span className="user-email">{user.email}</span>
            <span className="user-role">{user.role}</span>
          </div>

          <nav className="main-nav">
            <button type="button" className="btn-history-nav" onClick={onHistory} title="View your edit history">
              📜 History{historyCount > 0 ? ` (${historyCount})` : ""}
            </button>
            <button type="button" onClick={onHelp}>How to use</button>
            <button type="button" className="btn-logout" onClick={onLogout}>Logout</button>
          </nav>
        </div>
      </div>
    </header>
  );
}
