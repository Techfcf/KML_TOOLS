import type { LoadPhase } from "../../hooks/useEngineLoader";

export function LoadOverlay({ phase, error }: { phase: LoadPhase; error: string }) {
  if (phase === "ready") return null;
  return (
    <div className="load-overlay" role="alert">
      {phase === "loading" ? (
        <div className="load-box"><span className="spinner" />Loading map and GIS tools…</div>
      ) : (
        <div className="load-box error">
          <b>The editor could not start.</b>
          <span>{error}</span>
          <span>Check your internet connection (Google Maps, Turf.js, JSTS and proj4 load online), then reopen the app.</span>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
        </div>
      )}
    </div>
  );
}
