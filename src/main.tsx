import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/theme.css";
import "./styles/layout.css";
import "./styles/engine.css";

// No <StrictMode>: it mounts effects twice in development, which would load the GIS engine twice.
createRoot(document.getElementById("root")!).render(<App />);
