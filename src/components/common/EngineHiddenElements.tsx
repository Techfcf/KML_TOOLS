import { memo } from "react";

/**
 * Elements the GIS engine still looks up by id, but which are no longer shown
 * (feature list + projection controls). Kept hidden so the engine works unchanged.
 * The visible parcel info lives in the right-side Parcel Details panel instead.
 */
export const EngineHiddenElements = memo(function EngineHiddenElements() {
  return (
    <div hidden aria-hidden>
      <input id="kmlFile" type="file" accept=".kml" />
      <div id="polygonList" />
      <div id="coordinateSystem" />
      <select id="reprojectProjectionSelect" defaultValue="EPSG:4326">
        <option value="EPSG:4326">WGS 84</option>
      </select>
      <button type="button" id="reprojectKmlButton" />
    </div>
  );
});
