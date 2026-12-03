import { EngineButton } from "../common/EngineButton";
import { memo } from "react";
import { TOOL_GROUPS, type ToolDef } from "../../config/tools";
import { runEngine } from "../../services/gisEngine";
import { UploadButton } from "./UploadButton";

/**
 * Engine-controlled button: the engine sets `disabled` and the `active` class
 * by id, so React renders it once with constant props and leaves it alone.
 */
const ToolButton = memo(function ToolButton({ tool }: { tool: ToolDef }) {
  return (
    <EngineButton
      id={tool.id}
      className={`tool${tool.id === "selectTool" ? " active" : ""}`}
      title={tool.hint}
      startsDisabled={tool.startsDisabled}
      onClick={(e) => (tool.passEvent ? runEngine(tool.command, e.nativeEvent) : runEngine(tool.command))}
    >
      <span className="tool-icon" aria-hidden>{tool.icon}</span>
      <span className="tool-label">{tool.label}</span>
    </EngineButton>
  );
});

/** Ribbon-style toolbar above the map, grouped by task. */
export const MapToolbar = memo(function MapToolbar({ onSave, hasData }: { onSave: () => void; hasData: boolean }) {
  return (
    <div id="toolbar" className="map-toolbar" role="toolbar" aria-label="GIS tools">
      {TOOL_GROUPS.map((group) => (
        <div className="tool-group" key={group.title}>
          <div className="tool-group-buttons">
            {group.title === "File" && <UploadButton hasData={hasData} />}
            {group.tools.map((tool) => <ToolButton key={tool.id} tool={tool} />)}
          </div>
          <span className="tool-group-title">{group.title}</span>
        </div>
      ))}
      <div className="tool-group save-group">
        <div className="tool-group-buttons">
          <EngineButton id="saveTool" className="tool save" startsDisabled title="Download the edited KML" onClick={onSave}>
            <span className="tool-icon" aria-hidden>💾</span>
            <span className="tool-label">Save KML</span>
          </EngineButton>
        </div>
        <span className="tool-group-title">Step 4</span>
      </div>
    </div>
  );
});
