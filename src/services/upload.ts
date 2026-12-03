import { runEngine } from "./gisEngine";

export type UploadMode = "replace" | "add";

/** Opens the file picker. "add" keeps the parcels already on the map. */
export function startUpload(mode: UploadMode) {
  (window as unknown as { gisUploadMode?: UploadMode }).gisUploadMode = mode;
  runEngine("openKmlUpload");
}
