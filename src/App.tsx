import { useCallback, useEffect, useMemo, useState } from "react";
import { HelpModal } from "./components/common/HelpModal";
import { LoadOverlay } from "./components/common/LoadOverlay";
import { Footer } from "./components/layout/Footer";
import { Header } from "./components/layout/Header";
import { StatusBar } from "./components/layout/StatusBar";
import { MapView } from "./components/map/MapView";
import { EngineHiddenElements } from "./components/common/EngineHiddenElements";
import { StepProgress, type StepStatus } from "./components/steps/StepProgress";
import { useEngineLoader } from "./hooks/useEngineLoader";
import { useEngineState } from "./hooks/useEngineState";
import { useAutoSelectFirst } from "./hooks/useAutoSelectFirst";
import { useLiveParcel } from "./hooks/useLiveParcel";
import { Sidebar } from "./components/sidebar/Sidebar";
import { runEngine } from "./services/gisEngine";

const ROOT_ID = "gis-app";

export default function App() {
  const { phase, error } = useEngineLoader();
  const state = useEngineState(ROOT_ID, phase === "ready");
  const [helpOpen, setHelpOpen] = useState(false);
  const snap = useLiveParcel(phase === "ready");
  useAutoSelectFirst(snap);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [saved, setSaved] = useState(false);

  // A new/cleared dataset means it has not been saved yet.
  useEffect(() => { if (!state.hasData) setSaved(false); }, [state.hasData]);

  const handleSave = useCallback(() => {
    runEngine("downloadKML");
    setSaved(true);
  }, []);

  const statuses = useMemo<StepStatus[]>(() => {
    const done = [state.hasData, state.editedCount > 0, saved];
    // A step left open while a later step is done counts as "skipped".
    const firstOpen = done.findIndex((d, i) => !d && !done.slice(i + 1).some(Boolean));
    return done.map((d, i) => {
      if (d) return "done";
      if (i === firstOpen) return "current";
      return i < firstOpen || firstOpen === -1 ? "skipped" : "upcoming";
    });
  }, [state.hasData, state.editedCount, saved]);

  return (
    <div id={ROOT_ID} className="page">
      <Header onHelp={() => setHelpOpen(true)} />
      <StepProgress statuses={statuses} />
      <main className="workspace">
        <Sidebar snap={snap} open={sidebarOpen} onToggle={() => setSidebarOpen((o) => !o)} />
        <MapView state={state} snap={snap} onSave={handleSave} />
        <EngineHiddenElements />
      </main>
      <StatusBar state={state} />
      <Footer />
      <LoadOverlay phase={phase} error={error} />
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
