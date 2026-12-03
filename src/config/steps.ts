export interface StepDef {
  number: number;
  title: string;
  short: string;
  help: string[];
}

/** The 3-step workflow shown in the progress bar and the "How to use" guide. */
export const STEPS: StepDef[] = [
  {
    number: 1,
    title: "Upload KML",
    short: "Open your parcel file",
    help: [
      "Click “📂 Upload KML” at the left of the toolbar and choose a .kml file.",
      "All parcels appear in the list on the left; the first one is selected automatically.",
    ],
  },
  {
    number: 2,
    title: "Edit Parcels",
    short: "Draw, split, merge, clip",
    help: [
      "Click a parcel in the left list (or on the map) — it is highlighted and zoomed to.",
      "Use the toolbar: Draw, Edit, Geoprocess. While a tool runs, click ✓ Finish or ✕ Cancel.",
      "A small popup on the map shows its area and coordinates — updated live while you drag vertices. Click ✎ Edit in the popup to start editing.",
      "Area uses the Google Earth formula: sphere with R = 6,378,137 m.",
    ],
  },
  {
    number: 3,
    title: "Save KML",
    short: "Download result",
    help: [
      "Click “💾 Save KML” in the toolbar.",
      "The KML downloads in WGS 84 with the Google Earth area (ha) for each parcel.",
    ],
  },
];
