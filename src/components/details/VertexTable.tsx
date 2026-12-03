import { useRef } from "react";
import type { VertexRing } from "../../services/geometry";
import { fmtCoord } from "../../services/units";

/** Live lat/lng table. Rows whose coordinate just changed flash yellow. */
export function VertexTable({ rings, featureKey }: { rings: VertexRing[]; featureKey: string }) {
  const prev = useRef<{ key: string; coords: Map<string, string> }>({ key: "", coords: new Map() });
  const sameFeature = prev.current.key === featureKey;
  const now = new Map<string, string>();

  const body = rings.map((ring, r) => (
    <tbody key={ring.label + r}>
      {rings.length > 1 && (
        <tr className="ring-row"><th colSpan={3}>{ring.label} · {ring.vertices.length} vertices</th></tr>
      )}
      {ring.vertices.map(([lng, lat], i) => {
        const id = `${r}:${i}`;
        const value = `${fmtCoord(lat)},${fmtCoord(lng)}`;
        now.set(id, value);
        const changed = sameFeature && prev.current.coords.get(id) !== value;
        return (
          <tr key={changed ? `${id}:${value}` : id} className={changed ? "flash" : undefined}>
            <td className="v-num">{i + 1}</td>
            <td>{fmtCoord(lat)}</td>
            <td>{fmtCoord(lng)}</td>
          </tr>
        );
      })}
    </tbody>
  ));
  prev.current = { key: featureKey, coords: now };

  return (
    <div className="vertex-scroll">
      <table className="vertex-table">
        <thead><tr><th>#</th><th>Latitude</th><th>Longitude</th></tr></thead>
        {body}
      </table>
    </div>
  );
}
