import { useEffect } from "react";
import { STEPS } from "../../config/steps";
import { TOOL_GROUPS } from "../../config/tools";

/** "How to use" guide — generated from config/steps.ts and config/tools.ts. */
export function HelpModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2 id="help-title">How to use the KML GIS Editor</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </header>
        <div className="modal-body">
          <ol className="help-steps">
            {STEPS.map((s) => (
              <li key={s.number}>
                <span className="step-badge">{s.number}</span>
                <div>
                  <h3>{s.title}</h3>
                  <ul>{s.help.map((h) => <li key={h}>{h}</li>)}</ul>
                </div>
              </li>
            ))}
          </ol>
          <h3 className="help-section">Toolbar reference</h3>
          <div className="help-tools">
            {TOOL_GROUPS.map((g) => (
              <div key={g.title}>
                <h4>{g.title}</h4>
                <dl>
                  {g.tools.map((t) => (
                    <div key={t.id}><dt>{t.icon} {t.label.replace(": OFF", "")}</dt><dd>{t.hint}</dd></div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="hint">Tip: an internet connection is required — Google Maps, Turf.js, JSTS and proj4 load online.</p>
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn btn-primary" onClick={onClose}>Got it</button>
        </footer>
      </div>
    </div>
  );
}
