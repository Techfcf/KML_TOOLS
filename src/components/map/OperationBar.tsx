import { EngineButton } from "../common/EngineButton";
import { memo } from "react";
import { TOOL_GROUPS } from "../../config/tools";
import { runEngine } from "../../services/gisEngine";

const Buttons = memo(function Buttons() {
  return (
    <>
      <EngineButton id="finishTool" className="tool finish" startsDisabled onClick={() => runEngine("finishOperation")}>✓ Finish</EngineButton>
      <EngineButton id="cancelTool" className="tool cancel" startsDisabled onClick={() => runEngine("cancelOperation")}>✕ Cancel</EngineButton>
    </>
  );
});

const ALL_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);

/** Yellow bar shown while a tool is running (draw, split, merge …). */
export function OperationBar({ visible, activeToolId }: { visible: boolean; activeToolId: string }) {
  const tool = ALL_TOOLS.find((t) => t.id === activeToolId);
  return (
    <div className={`operation-bar ${visible ? "show" : ""}`} role="region" aria-label="Current operation">
      <span className="operation-text">
        <b>{tool ? `${tool.icon} ${tool.label}` : "Operation"} in progress</b>
        {tool && <small>{tool.hint}</small>}
      </span>
      <Buttons />
    </div>
  );
}
