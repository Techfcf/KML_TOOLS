import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// base "./" + single-file output lets dist/index.html open directly from disk
// (file://) via START_KML_GIS_EDITOR.bat — no web server needed to run the app.
export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "dist", emptyOutDir: true },
});
