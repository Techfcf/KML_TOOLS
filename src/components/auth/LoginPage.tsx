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
      <div className="login-card" role="main">
        <div className="login-brand">
          <svg className="brand-logo" viewBox="0 0 40 40" aria-hidden>
            <rect width="40" height="40" rx="9" fill="currentColor" />
            <path d="M9 29 L15 11 L27 14 L31 26 Z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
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

        <form className="login-form" onSubmit={handleSubmit}>
          <h2>Sign in to continue</h2>
          <p className="login-subtitle">
            Use your survey portal credentials. You will only see and save KML data in projects assigned to your account.
          </p>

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
            {submitting ? "Signing in…" : "Sign In & Open GIS Editor"}
          </button>
        </form>

        <footer className="login-foot">
          <span>Version {APP.version}</span>
          <span title="Configured backend endpoint">API: {API_BASE_URL}</span>
        </footer>
      </div>
    </div>
  );
}
