import { useEffect, useRef, useState } from "react";
import { startUpload } from "../../services/upload";

/**
 * Toolbar "Upload KML". With parcels already loaded it asks whether the new
 * file should replace them or be added to them.
 */
export function UploadButton({ hasData }: { hasData: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = (mode: "replace" | "add") => {
    setOpen(false);
    startUpload(mode);
  };

  return (
    <div className="upload-wrap" ref={ref}>
      <button
        type="button"
        id="uploadKmlButton"
        className="tool"
        title="Open a .kml file"
        aria-haspopup={hasData}
        aria-expanded={open}
        onClick={() => (hasData ? setOpen((o) => !o) : choose("replace"))}
      >
        <span className="tool-icon" aria-hidden>📂</span>
        <span className="tool-label">Upload KML{hasData ? " ▾" : ""}</span>
      </button>
      {open && (
        <div className="upload-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => choose("add")}>
            <b>➕ Add to current parcels</b>
            <small>Keep the parcels on the map and add the new file’s parcels</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose("replace")}>
            <b>🔄 Replace current parcels</b>
            <small>Remove everything and open only the new file (unsaved edits are lost)</small>
          </button>
        </div>
      )}
    </div>
  );
}
