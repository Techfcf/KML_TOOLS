import { APP } from "../../config/app.config";

export function Footer() {
  return (
    <footer className="site-footer">
      <span>© {new Date().getFullYear()} {APP.department} · {APP.name} v{APP.version}</span>
      <span>WGS 84 · Area: Google Earth spherical formula (R = 6,378,137 m)</span>
    </footer>
  );
}
