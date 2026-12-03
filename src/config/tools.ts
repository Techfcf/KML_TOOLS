import type { EngineCommand } from "../types/engine";

export interface ToolDef {
  /** DOM id — the GIS engine enables/disables and highlights buttons by this id. */
  id: string;
  label: string;
  icon: string;
  command: EngineCommand;
  hint: string;
  /** Disabled until the engine enables it. */
  startsDisabled?: boolean;
  /** Engine command receives the click event (needed by deleteSelected). */
  passEvent?: boolean;
}

export interface ToolGroup {
  title: string;
  tools: ToolDef[];
}

/**
 * Map toolbar layout. To add/move a tool, edit this list only.
 * Finish / Cancel / Save live in the operation bar (see OperationBar.tsx).
 */
export const TOOL_GROUPS: ToolGroup[] = [
  {
    title: "File", // the Upload KML button (with Add/Replace menu) is added by MapToolbar
    tools: [
      { id: "zoomAllTool", label: "Zoom all", icon: "🔍", command: "zoomAll", hint: "Zoom to all parcels" },
    ],
  },
  {
    title: "Select",
    tools: [
      { id: "selectTool", label: "Select", icon: "✋", command: "activateSelect", hint: "Click a feature on the map to select it" },
      { id: "deselectTool", label: "Deselect", icon: "✖", command: "deselectPolygon", hint: "Clear the current selection" },
    ],
  },
  {
    title: "Draw",
    tools: [
      { id: "drawTool", label: "Polygon", icon: "⬠", command: "activateDraw", hint: "Click the map to add vertices, then Finish" },
      { id: "drawLineTool", label: "Polyline", icon: "／", command: "activateDrawLine", hint: "Draw a line feature" },
      { id: "addPointTool", label: "Point", icon: "•", command: "activateAddPoint", hint: "Add a point feature" },
    ],
  },
  {
    title: "Edit",
    tools: [
      { id: "editTool", label: "Edit", icon: "✎", command: "activateEdit", hint: "Drag vertices of the selected feature", startsDisabled: true },
      { id: "addVertexTool", label: "Add Vertex", icon: "＋", command: "activateAddVertex", hint: "Add a vertex to the selected feature", startsDisabled: true },
      { id: "deleteVertexTool", label: "Del Vertex", icon: "−", command: "activateDeleteVertex", hint: "Remove a vertex from the selected feature", startsDisabled: true },
      { id: "snappingTool", label: "Snapping: OFF", icon: "🧲", command: "toggleSnapping", hint: "Snap to nearby vertices and edges" },
    ],
  },
  {
    title: "Geoprocess",
    tools: [
      { id: "clipTool", label: "Clip", icon: "✂", command: "activateClip", hint: "Cut a hole/area out of the selected polygon" },
      { id: "splitTool", label: "Split", icon: "⫽", command: "activateSplit", hint: "Draw a line across a polygon to split it" },
      { id: "mergeTool", label: "Merge", icon: "🔗", command: "activateMerge", hint: "Pick several polygons and join them" },
      { id: "polylineToPolygonTool", label: "Line → Poly", icon: "◈", command: "activatePolylineToPolygon", hint: "Convert the selected polyline to a polygon" },
    ],
  },
  {
    title: "History",
    tools: [
      { id: "undoTool", label: "Undo", icon: "↩", command: "undoAction", hint: "Undo last change", startsDisabled: true },
      { id: "redoTool", label: "Redo", icon: "↪", command: "redoAction", hint: "Redo last undone change", startsDisabled: true },
      { id: "deleteTool", label: "Delete", icon: "🗑", command: "deleteSelected", hint: "Delete the selected feature", passEvent: true },
    ],
  },
];
