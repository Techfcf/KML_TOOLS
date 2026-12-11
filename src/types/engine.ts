export type ApprovalStatus = "pending" | "approved" | "not_approved";

/**
 * Every global function of public/engine/legacy-engine.js that the React UI calls.
 * Add a name here before calling a new engine function from React.
 */
export type EngineCommand =
  | "activateSelect" | "deselectPolygon"
  | "activateDraw" | "activateDrawLine" | "activateAddPoint"
  | "activateEdit" | "activateAddVertex" | "activateDeleteVertex" | "toggleSnapping"
  | "activateClip" | "activateSplit" | "activateMerge" | "activatePolylineToPolygon"
  | "undoAction" | "redoAction" | "deleteSelected"
  | "finishOperation" | "cancelOperation" | "downloadKML"
  | "openKmlUpload" | "selectPolygon"
  | "zoomAll" | "zoomSelected" | "clearEverything"
  | "selectWaybackIndex" | "previewWaybackIndex" | "stepWayback" | "clearWaybackImagery";

/** Live UI state read from the engine's DOM after every change. */
export interface EngineState {
  featureCount: number;
  editedCount: number;
  hasData: boolean;
  hasSelection: boolean;
  inOperation: boolean;
  activeToolId: string;
  statusText: string;
}

/** Geometry as stored by the engine (GeoJSON, [lng, lat]). */
export interface Geometry {
  type: "Polygon" | "MultiPolygon" | "LineString" | "MultiLineString" | "Point" | string;
  coordinates: unknown;
}

/** Returned by window.gisLiveSnapshot() (public/engine/google-earth-area.js). */
export interface LiveSnapshot {
  mode: string;
  features: {
    index: number;
    name: string;
    type?: string;
    areaSqM: number;
    edited: boolean;
    visible?: boolean;
    featureId: string;
    /** KML ExtendedData fields (Data / SimpleData) and Description. */
    attributes: Record<string, string>;
  }[];
  selectedIndex: number;
  selected: { name: string; geometry: Geometry; areaSqM: number; lengthM: number } | null;
  drawing: { mode: string; coordinates: [number, number][]; areaSqM: number; lengthM: number } | null;
  totalAreaSqM: number;
}

export interface WaybackLayerInfo {
  index: number;
  year: number;
  month: number;
  day: number;
  title: string;
  identifier: string;
}

export interface WaybackState {
  layers: WaybackLayerInfo[];
  selectedIndex: number;
  statusText: string;
  loading: boolean;
  error: boolean;
  mapZoom: number | null;
  nativeZoom: number | null;
  metersPerPx: number | null;
}
