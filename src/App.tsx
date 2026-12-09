import { useCallback, useEffect, useMemo, useState } from "react";
import { LoginPage } from "./components/auth/LoginPage";
import { BucketFilesModal } from "./components/bucket/BucketFilesModal";
import { SaveKmlModal } from "./components/bucket/SaveKmlModal";
import { EngineHiddenElements } from "./components/common/EngineHiddenElements";
import { HelpModal } from "./components/common/HelpModal";
import { LoadOverlay } from "./components/common/LoadOverlay";
import { HistoryModal } from "./components/history/HistoryModal";
import { Footer } from "./components/layout/Footer";
import { Header } from "./components/layout/Header";
import { StatusBar } from "./components/layout/StatusBar";
import { MapView } from "./components/map/MapView";
import { Sidebar } from "./components/sidebar/Sidebar";
import { StepProgress, type StepStatus } from "./components/steps/StepProgress";
import { useAutoSelectFirst } from "./hooks/useAutoSelectFirst";
import { useEngineLoader } from "./hooks/useEngineLoader";
import { useEngineState } from "./hooks/useEngineState";
import { useLiveParcel } from "./hooks/useLiveParcel";
import { fetchHistory, fetchSession, getStoredToken, recordHistory, setStoredToken } from "./services/api";
import type { AuthUser, HistoryEntry, ProjectInfo } from "./types/auth";

const ROOT_ID = "gis-app";

interface WorkspaceProps {
  user: AuthUser;
  projects: ProjectInfo[];
  onLogout: () => void;
}

function GisEditorWorkspace({ user, projects, onLogout }: WorkspaceProps) {
  const { phase, error } = useEngineLoader();
  const state = useEngineState(ROOT_ID, phase === "ready");
  const [helpOpen, setHelpOpen] = useState(false);
  const [bucketOpen, setBucketOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>(
    () => projects[0]?.project_code || ""
  );
  const [activeFileName, setActiveFileName] = useState("");
  const snap = useLiveParcel(phase === "ready");
  useAutoSelectFirst(snap);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!projects.some((p) => p.project_code === selectedProjectCode)) {
      setSelectedProjectCode(projects[0]?.project_code || "");
    }
  }, [projects, selectedProjectCode]);

  const activeProject = useMemo(
    () => projects.find((p) => p.project_code === selectedProjectCode) || null,
    [projects, selectedProjectCode]
  );

  const refreshHistory = useCallback(() => {
    fetchHistory({ scope: "mine", limit: 200 })
      .then((res) => setHistoryEntries(res.entries || []))
      .catch(() => {
        // Non-fatal if offline briefly
      });
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const logUserAction = useCallback(
    (payload: {
      actionType: string;
      parcelName?: string;
      parcelId?: string;
      beforeValue?: string;
      afterValue?: string;
      details?: string;
      fileName?: string;
    }) => {
      const targetFile = payload.fileName ?? activeFileName;
      recordHistory({
        projectCode: selectedProjectCode || null,
        fileName: targetFile || null,
        parcelName: payload.parcelName || null,
        parcelId: payload.parcelId || null,
        actionType: payload.actionType,
        details: payload.details || null,
        beforeValue: payload.beforeValue || null,
        afterValue: payload.afterValue || null,
      })
        .then((res) => {
          if (res.entry) {
            setHistoryEntries((prev) => [res.entry, ...prev].slice(0, 200));
          }
        })
        .catch(() => {
          // Keep editing smooth even if history POST fails transiently
        });
    },
    [selectedProjectCode, activeFileName]
  );

  // Listen for GIS engine commits (edit, draw, split, merge, clip, delete, status change).
  useEffect(() => {
    const onHistoryEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        actionType?: string;
        parcelName?: string;
        parcelId?: string;
        beforeValue?: string;
        afterValue?: string;
        details?: string;
      } | undefined;
      if (!detail?.actionType) return;
      logUserAction({
        actionType: detail.actionType,
        parcelName: detail.parcelName,
        parcelId: detail.parcelId,
        beforeValue: detail.beforeValue,
        afterValue: detail.afterValue,
        details: detail.details,
      });
    };
    window.addEventListener("gis:history", onHistoryEvent);
    return () => window.removeEventListener("gis:history", onHistoryEvent);
  }, [logUserAction]);

  // Track local KML filename when uploaded from disk so Save modal defaults to it.
  useEffect(() => {
    const input = document.getElementById("kmlFile") as HTMLInputElement | null;
    if (!input) return;
    const onFileChange = () => {
      const f = input.files?.[0];
      if (f?.name) {
        setActiveFileName(f.name);
        logUserAction({
          actionType: "kml_open",
          fileName: f.name,
          afterValue: f.name,
          details: `Opened local KML file: ${f.name}`,
        });
      }
    };
    input.addEventListener("change", onFileChange);
    return () => input.removeEventListener("change", onFileChange);
  }, [phase, logUserAction]);

  // A new/cleared dataset means it has not been saved yet.
  useEffect(() => {
    if (!state.hasData) setSaved(false);
  }, [state.hasData]);

  const handleSave = useCallback(() => {
    setSaveOpen(true);
  }, []);

  const statuses = useMemo<StepStatus[]>(() => {
    const done = [state.hasData, state.editedCount > 0, saved];
    const firstOpen = done.findIndex((d, i) => !d && !done.slice(i + 1).some(Boolean));
    return done.map((d, i) => {
      if (d) return "done";
      if (i === firstOpen) return "current";
      return i < firstOpen || firstOpen === -1 ? "skipped" : "upcoming";
    });
  }, [state.hasData, state.editedCount, saved]);

  return (
    <div id={ROOT_ID} className="page">
      <Header
        onHelp={() => setHelpOpen(true)}
        onHistory={() => setHistoryOpen(true)}
        historyCount={historyEntries.length}
        user={user}
        projects={projects}
        selectedProjectCode={selectedProjectCode}
        onSelectProject={(code) => setSelectedProjectCode(code)}
        onLogout={onLogout}
      />
      <StepProgress statuses={statuses} />
      <main className="workspace">
        <Sidebar
          snap={snap}
          open={sidebarOpen}
          onToggle={() => setSidebarOpen((o) => !o)}
          onOpenBucket={() => setBucketOpen(true)}
        />
        <MapView
          state={state}
          snap={snap}
          project={activeProject}
          activeFileName={activeFileName}
          onSave={handleSave}
          onSavedToSameFile={(name) => {
            setActiveFileName(name);
            setSaved(true);
            refreshHistory();
          }}
          onOpenBucket={() => setBucketOpen(true)}
        />
        <EngineHiddenElements />
      </main>
      <StatusBar state={state} />
      <Footer />
      <LoadOverlay phase={phase} error={error} />
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {bucketOpen && (
        <BucketFilesModal
          project={activeProject}
          user={user}
          hasExistingData={state.hasData}
          onLoaded={(name) => {
            setActiveFileName(name);
            logUserAction({
              actionType: "kml_open",
              fileName: name,
              afterValue: name,
              details: `Opened KML from project bucket: ${name}`,
            });
          }}
          onClose={() => setBucketOpen(false)}
        />
      )}
      {saveOpen && (
        <SaveKmlModal
          project={activeProject}
          defaultFileName={activeFileName}
          onSavedToBucket={(name) => {
            setActiveFileName(name);
            setSaved(true);
            refreshHistory();
          }}
          onLocalDownloaded={() => {
            setSaved(true);
            logUserAction({
              actionType: "kml_save",
              fileName: activeFileName || "Updated_KML.kml",
              afterValue: "Local download",
              details: "Downloaded KML locally",
            });
          }}
          onClose={() => setSaveOpen(false)}
        />
      )}
      {historyOpen && (
        <HistoryModal
          user={user}
          projects={projects}
          selectedProjectCode={selectedProjectCode}
          recentEntries={historyEntries}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [checkingSession, setCheckingSession] = useState<boolean>(() => !!getStoredToken());
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    let cancelled = false;
    fetchSession()
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        setProjects(res.accessible_projects || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setStoredToken(null);
        setSessionError(err instanceof Error ? err.message : "Session expired. Please log in again.");
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoginSuccess = useCallback((loggedUser: AuthUser, accessibleProjects: ProjectInfo[]) => {
    setUser(loggedUser);
    setProjects(accessibleProjects);
    setSessionError("");
  }, []);

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    window.location.reload();
  }, []);

  if (checkingSession) {
    return (
      <div className="load-overlay" role="status">
        <div className="load-box">
          <span className="spinner" />
          Checking your session…
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onSuccess={handleLoginSuccess} initialError={sessionError} />;
  }

  return <GisEditorWorkspace user={user} projects={projects} onLogout={handleLogout} />;
}
