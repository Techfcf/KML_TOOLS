# KML GIS Editor — React + TypeScript

Land parcel editing with Google Earth area (sphere, R = 6,378,137 m) and live vertex coordinates.
All existing GIS tools (draw, edit, clip, split, merge, undo/redo, snapping,
UTM areas, Esri Wayback) are kept — the engine is unchanged; only the interface is new.

## Run it (no Node needed)

Double-click **`START_KML_GIS_EDITOR.bat`**. It opens `dist/index.html` in Edge/Chrome.
An internet connection is needed (Google Maps, Turf.js, JSTS, proj4 load online).

## Change it (Node 18+ needed)

```bash
npm install        # once
npm run dev        # live preview at http://localhost:5173 while you edit
npm run build      # type-check + rebuild dist/ (then use the .bat again)
```

## The 4-step workflow

1. **Upload KML** — “📂 Upload KML” at the left of the toolbar.
2. **Edit Parcels** — all parcels are listed on the left (first one auto-selected). Click one to highlight and zoom; a small popup on the map shows its area and vertex lat/lng, updating live. Click **✎ Edit** in the popup to edit.
3. **Save KML** — green “Save KML” button. Areas in the KML use the same Google Earth formula.

The progress bar under the header ticks off each step automatically.

## File structure

```
kml-gis-editor-react/
├─ START_KML_GIS_EDITOR.bat     one-click launcher (opens dist/index.html)
├─ index.html                   Vite entry page
├─ package.json / tsconfig.json / vite.config.ts
├─ .env.example                 optional: your own Google Maps key
├─ public/
│  └─ engine/
│     ├─ legacy-engine.js       GIS engine (unchanged)
│     └─ google-earth-area.js   Google Earth area formula + live snapshot for the panel
├─ dist/                        built app — what the .bat opens
└─ src/
   ├─ main.tsx                  starts React
   ├─ App.tsx                   page layout + step logic
   ├─ config/                   ← edit these to change the app without touching components
   │  ├─ app.config.ts          name, version, API key, CDN scripts
   │  ├─ steps.ts               4 steps + help text
   │  └─ tools.ts               toolbar groups, icons, labels, tooltips
   ├─ types/engine.ts           typed list of engine commands + UI state
   ├─ services/
   │  ├─ gisEngine.ts           runEngine() bridge + reads engine state
   │  ├─ geometry.ts            geometry → vertex lists for the table
   │  ├─ units.ts               ha / m² / acre / ft² formatting
   │  └─ scriptLoader.ts        loads CDN scripts in order
   ├─ hooks/
   │  ├─ useEngineLoader.ts     loads Turf/JSTS/proj4/engine/Google Maps
   │  ├─ useEngineState.ts      keeps React in sync with the engine
   │  ├─ useLiveParcel.ts       live area + coordinates (polls every 150 ms)
   │  └─ useAutoSelectFirst.ts  selects parcel 1 after each upload
   ├─ components/
   │  ├─ layout/                Header, Footer, StatusBar
   │  ├─ steps/StepProgress.tsx 1-2-3-4 progress bar
   │  ├─ sidebar/Sidebar.tsx    left parcel list (search, area, edited tag)
   │  ├─ details/               ParcelPopup + VertexTable (popup on the map)
   │  ├─ map/                   MapView, MapToolbar, OperationBar, HistoricalImagery
   │  └─ common/                EngineButton, EngineHiddenElements, HelpModal, LoadOverlay
   └─ styles/
      ├─ theme.css              colours, fonts, buttons (re-theme here)
      ├─ layout.css             page layout
      └─ engine.css             styles for the engine’s feature list / area table
```

## Common updates

| I want to…                          | Edit                                   |
|-------------------------------------|----------------------------------------|
| Rename the app / change version     | `src/config/app.config.ts`             |
| Use my own Google Maps key          | copy `.env.example` → `.env`           |
| Add, remove or reorder a tool       | `src/config/tools.ts`                  |
| Change the Earth radius             | `EARTH_RADIUS_M` in `public/engine/google-earth-area.js` |
| Change what the popup shows         | `src/components/details/ParcelPopup.tsx` |
| Change step names / help text       | `src/config/steps.ts`                  |
| Change colours                      | `src/styles/theme.css` (`:root` variables) |

## How React and the engine work together

- The engine finds elements **by id** (`#map`, `#polygonList`, `#undoTool` …) and enables/disables them itself.
  Keep those ids when editing components.
- React calls engine functions only through `runEngine("command")` (`services/gisEngine.ts`).
  To call a new engine function, add its name to `EngineCommand` in `types/engine.ts`.
- Buttons the engine enables/disables use `<EngineButton startsDisabled>` — **not** `<button disabled>`,
  because React ignores clicks on buttons whose `disabled` prop was true.
- `useEngineState` watches the page and gives React feature counts, selection, active tool etc.

## Area formula

`public/engine/google-earth-area.js` uses the same algorithm as Google Earth / Google Maps
(`google.maps.geometry.spherical.computeArea`): a sphere with **R = 6,378,137 m**.
It replaces the engine’s area functions, so the panel, the feature popups and the saved KML all show the same value.
