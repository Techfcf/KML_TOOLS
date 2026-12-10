import { useState, type FormEvent } from "react";
import { APP, API_BASE_URL } from "../../config/app.config";
import { loginUser } from "../../services/api";
import type { AuthUser, ProjectInfo } from "../../types/auth";

interface Props {
  onSuccess: (user: AuthUser, projects: ProjectInfo[]) => void;
  initialError?: string;
}

export function LoginPage({ onSuccess, initialError = "" }: Props) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError("Please enter both Email/ID and Password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await loginUser(identifier.trim(), password);
      onSuccess(res.user, res.accessible_projects || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="portal-utility-bar">
        <span>{APP.department} &bull; Official Land Parcel &amp; KML Workspace</span>
        <span className="portal-status-pill">
          <span className="portal-status-dot" aria-hidden />
          Authorized Access Portal &bull; v{APP.version}
        </span>
      </div>

      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand">
            <svg className="brand-logo portal-logo" viewBox="0 0 40 40" aria-hidden>
              <rect width="40" height="40" rx="9" fill="currentColor" />
              <path
                d="M9 29 L15 11 L27 14 L31 26 Z"
                fill="rgba(242, 169, 0, 0.16)"
                stroke="#fff"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <circle cx="9" cy="29" r="2.6" fill="#ffc94d" />
              <circle cx="15" cy="11" r="2.6" fill="#ffc94d" />
              <circle cx="27" cy="14" r="2.6" fill="#ffc94d" />
              <circle cx="31" cy="26" r="2.6" fill="#ffc94d" />
            </svg>
            <div>
              <span className="login-dept">{APP.department}</span>
              <h1>{APP.name}</h1>
              <p>{APP.tagline}</p>
            </div>
          </div>

          <div className="portal-header-badges" aria-label="Platform standards">
            <span>WGS-84 / KML 2.2</span>
            <span>Project-Scoped Cloud Storage</span>
          </div>
        </div>
      </header>

      <main className="portal-main">
        <div className="portal-grid">
          <section className="portal-hero-info" aria-labelledby="portal-hero-title">
            <span className="portal-eyebrow">Geospatial Survey &amp; Boundary Governance</span>
            <h2 id="portal-hero-title">
              Official Parcel Inspection, Verification &amp; KML Editing Portal
            </h2>
            <p className="portal-lead">
              Sign in with your survey organization account to inspect assigned land parcels, edit
              polygon boundaries on satellite imagery, track approval statuses, and sync verified
              KML files directly with project cloud storage.
            </p>

            <div className="portal-features">
              <article className="portal-feature-card">
                <div className="portal-feature-icon" aria-hidden>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 18L9 6l8 3 3 9H4z" strokeLinejoin="round" />
                    <circle cx="9" cy="6" r="1.5" fill="currentColor" />
                    <circle cx="17" cy="9" r="1.5" fill="currentColor" />
                  </svg>
                </div>
                <div>
                  <h3>Google Earth Area Accuracy</h3>
                  <p>
                    Spherical geodetic engine (R&nbsp;=&nbsp;6,378,137&nbsp;m) matching Google Earth
                    with live area, perimeter, and vertex coordinate inspection.
                  </p>
                </div>
              </article>

              <article className="portal-feature-card">
                <div className="portal-feature-icon" aria-hidden>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 11l3 3L22 4" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" strokeLinecap="round" />
                  </svg>
                </div>
                <div>
                  <h3>Single-File Approval Workflow</h3>
                  <p>
                    Review parcels across Pending, Approved, and Not Approved queues with
                    ExtendedData status stored cleanly inside the KML file.
                  </p>
                </div>
              </article>

              <article className="portal-feature-card">
                <div className="portal-feature-icon" aria-hidden>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <h3>Project Isolation &amp; Audit History</h3>
                  <p>
                    Strict project-level access control backed by Cloud Storage and PostgreSQL edit
                    logs recording every save, edit, and status change.
                  </p>
                </div>
              </article>
            </div>

            <div className="portal-workflow" aria-label="Workflow steps">
              <div className="portal-workflow-step">
                <b>01</b>
                <span>Authenticate with Survey ID</span>
              </div>
              <div className="portal-workflow-step">
                <b>02</b>
                <span>Load Assigned Project KML</span>
              </div>
              <div className="portal-workflow-step">
                <b>03</b>
                <span>Verify, Approve &amp; Sync</span>
              </div>
            </div>
          </section>

          <section className="login-card" aria-labelledby="login-card-title">
            <div className="login-card-head">
              <div className="login-card-lock" aria-hidden>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </div>
              <div>
                <h2 id="login-card-title">Authorized Personnel Sign In</h2>
                <p className="login-subtitle">
                  Use your survey portal credentials to open assigned project workspaces.
                </p>
              </div>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}

              <label className="field">
                <span>Email or User ID</span>
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. spatel@fcfindia.in"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  disabled={submitting}
                  autoFocus
                />
              </label>

              <label className="field">
                <span>Password</span>
                <div className="password-wrap">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="btn-inline-toggle"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </label>

              <button type="submit" className="btn btn-primary btn-block login-submit" disabled={submitting}>
                {submitting ? "Verifying Credentials…" : "Sign In & Open GIS Editor"}
              </button>

              <p className="login-security-note">
                Access is restricted to authorized project members. All parcel edits and status
                updates are logged with user identity and timestamp.
              </p>
            </form>

            <div className="login-foot">
              <span>Portal v{APP.version}</span>
              <span className="login-api-text" title={API_BASE_URL}>
                {API_BASE_URL}
              </span>
            </div>
          </section>
        </div>
      </main>

      <footer className="portal-footer">
        <span>
          &copy; {new Date().getFullYear()} {APP.department} &mdash; {APP.name}
        </span>
        <span>Geospatial Verification &amp; Cloud KML Infrastructure</span>
      </footer>
    </div>
  );
}
