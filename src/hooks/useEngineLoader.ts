import { useEffect, useState } from "react";
import { ENGINE_SCRIPTS, GOOGLE_MAPS_KEY, GOOGLE_MAPS_URL } from "../config/app.config";
import { loadScript, loadScriptsInOrder } from "../services/scriptLoader";

export type LoadPhase = "loading" | "ready" | "error";

/**
 * Loads Turf, JSTS, proj4, the GIS engine and Google Maps — after React has
 * rendered the DOM the engine needs (#map, #kmlFile, tool buttons …).
 */
export function useEngineLoader() {
  const [phase, setPhase] = useState<LoadPhase>("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    if ((window as unknown as { __gisLoaded?: boolean }).__gisLoaded) {
      setPhase("ready");
      return;
    }
    (window as unknown as { __gisLoaded?: boolean }).__gisLoaded = true;

    loadScriptsInOrder(ENGINE_SCRIPTS)
      .then(() => loadScript(GOOGLE_MAPS_URL(GOOGLE_MAPS_KEY)))
      .then(() => !disposed && setPhase("ready"))
      .catch((err: Error) => {
        console.error(err);
        if (!disposed) {
          setError(err.message);
          setPhase("error");
        }
      });
    return () => {
      disposed = true;
    };
  }, []);

  return { phase, error };
}
