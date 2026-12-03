import type { Geometry } from "../types/engine";

export type LngLat = [number, number];

export interface VertexRing {
  label: string;
  vertices: LngLat[];
}

/** Drops the closing vertex that repeats the first one. */
function openRing(ring: LngLat[]): LngLat[] {
  if (ring.length > 1) {
    const [f, l] = [ring[0], ring[ring.length - 1]];
    if (f[0] === l[0] && f[1] === l[1]) return ring.slice(0, -1);
  }
  return ring;
}

/** Flattens any geometry into labelled vertex lists for the coordinate table. */
export function vertexRings(g: Geometry | undefined | null): VertexRing[] {
  if (!g) return [];
  switch (g.type) {
    case "Point":
      return [{ label: "Point", vertices: [g.coordinates as LngLat] }];
    case "LineString":
      return [{ label: "Line", vertices: g.coordinates as LngLat[] }];
    case "MultiLineString":
      return (g.coordinates as LngLat[][]).map((l, i) => ({ label: `Line ${i + 1}`, vertices: l }));
    case "Polygon":
      return (g.coordinates as LngLat[][]).map((r, i) => ({
        label: i === 0 ? "Boundary" : `Hole ${i}`,
        vertices: openRing(r),
      }));
    case "MultiPolygon":
      return (g.coordinates as LngLat[][][]).flatMap((poly, p) =>
        poly.map((r, i) => ({ label: `Part ${p + 1} · ${i === 0 ? "Boundary" : `Hole ${i}`}`, vertices: openRing(r) })),
      );
    default:
      return [];
  }
}

export const isAreal = (g?: Geometry | null) => g?.type === "Polygon" || g?.type === "MultiPolygon";
