import { APP } from "../../config/app.config";

interface Props {
  onHelp: () => void;
}

/** Two-tier portal header: thin department strip + main title bar. */
export function Header({ onHelp }: Props) {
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
        <nav className="main-nav">
          <a className="active" href="#editor">Editor</a>
          <button type="button" onClick={onHelp}>How to use</button>
        </nav>
      </div>
    </header>
  );
}
