/* =========================================================================
   GOOGLE EARTH AREA + LIVE SNAPSHOT  (loaded right after legacy-engine.js)

   - Replaces the engine's projection-based area with the same spherical
     formula Google Earth / Google Maps use:
       google.maps.geometry.spherical.computeArea(path)  →  sphere, R = 6,378,137 m
   - Exposes window.gisLiveSnapshot() so the React panel can show the
     selected parcel's area and vertex coordinates live while editing.
   The engine file itself is not modified.
========================================================================= */
(function () {
  "use strict";

  var EARTH_RADIUS_M = 6378137; // Google Earth sphere radius (≈ 6378 km)
  var RAD = Math.PI / 180;

  /* --- Google's spherical polygon area (same as SphericalUtil.computeSignedArea) --- */
  function polarTriangleArea(tan1, lng1, tan2, lng2) {
    var dLng = lng1 - lng2;
    var t = tan1 * tan2;
    return 2 * Math.atan2(t * Math.sin(dLng), 1 + t * Math.cos(dLng));
  }

  /** ring = [[lng, lat], ...] → area in m² (always positive). */
  function ringAreaSqM(ring) {
    if (!Array.isArray(ring) || ring.length < 3) return 0;
    var prev = ring[ring.length - 1];
    var prevTan = Math.tan((Math.PI / 2 - prev[1] * RAD) / 2);
    var prevLng = prev[0] * RAD;
    var total = 0;
    for (var i = 0; i < ring.length; i++) {
      var tan = Math.tan((Math.PI / 2 - ring[i][1] * RAD) / 2);
      var lng = ring[i][0] * RAD;
      total += polarTriangleArea(tan, lng, prevTan, prevLng);
      prevTan = tan;
      prevLng = lng;
    }
    return Math.abs(total * EARTH_RADIUS_M * EARTH_RADIUS_M);
  }

  function polygonAreaSqM(rings) {
    var a = 0;
    (rings || []).forEach(function (ring, i) { a += i === 0 ? ringAreaSqM(ring) : -ringAreaSqM(ring); });
    return Math.max(0, a);
  }

  function geometryAreaSqM(g) {
    if (!g) return 0;
    if (g.type === "Polygon") return polygonAreaSqM(g.coordinates);
    if (g.type === "MultiPolygon") return g.coordinates.reduce(function (s, p) { return s + polygonAreaSqM(p); }, 0);
    return 0;
  }

  /* --- Great-circle distance on the same sphere (Google computeDistanceBetween) --- */
  function distanceM(a, b) {
    var lat1 = a[1] * RAD, lat2 = b[1] * RAD;
    var dLat = lat2 - lat1, dLng = (b[0] - a[0]) * RAD;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function pathLengthM(coords, closed) {
    var d = 0;
    for (var i = 1; i < coords.length; i++) d += distanceM(coords[i - 1], coords[i]);
    if (closed && coords.length > 2) {
      var f = coords[0], l = coords[coords.length - 1];
      if (f[0] !== l[0] || f[1] !== l[1]) d += distanceM(l, f);
    }
    return d;
  }

  function geometryLengthM(g) {
    if (!g) return 0;
    if (g.type === "LineString") return pathLengthM(g.coordinates, false);
    if (g.type === "Polygon") return pathLengthM(g.coordinates[0] || [], true);
    if (g.type === "MultiPolygon") return g.coordinates.reduce(function (s, p) { return s + pathLengthM(p[0] || [], true); }, 0);
    if (g.type === "MultiLineString") return g.coordinates.reduce(function (s, l) { return s + pathLengthM(l, false); }, 0);
    return 0;
  }

  /* --- Make the engine use Google Earth area everywhere (list, popups, saved KML) --- */
  var toHa = function (g) { return Number((geometryAreaSqM(g) / 10000).toFixed(6)); };
  areaBeforeHaForGeometry = function (g) { return toHa(g); };
  areaAfterHaForGeometry = function (g) { return toHa(g); };

  // Projection UI is removed: keep the engine on WGS 84 and drop projection hints.
  exportProjection = "EPSG:4326";
  var originalSetStatus = setStatus;
  setStatus = function (msg) {
    return originalSetStatus(String(msg).replace(/\s*Select a projection and click Reproject KML when needed\.?/i, ""));
  };

  // The React popup replaces the engine's Google InfoWindow (which still showed projection fields).
  showFeatureInfo = function () {
    if (featureInfoWindow) featureInfoWindow.close();
  };

  /* --- Upload: "replace" (default) or "add" to the parcels already loaded --- */
  window.gisUploadMode = "replace";
  window.gisFirstNewIndex = 0;
  var originalLoadKML = loadKML;
  loadKML = function (text, options) {
    var mode = window.gisUploadMode;
    window.gisUploadMode = "replace";
    if (mode !== "add" || !polygons.length) {
      window.gisFirstNewIndex = 0;
      return originalLoadKML(text, options);
    }
    var kept = polygons.slice();
    var keptEdited = kept.filter(function (p) { return editedFeatureObjects.has(p); });
    originalLoadKML(text, options); // clears the map, then loads the new file
    var added = polygons;
    polygons = kept.concat(added);
    keptEdited.forEach(function (p) { editedFeatureObjects.add(p); });
    window.gisFirstNewIndex = kept.length;
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomAll();
    setStatus("Added " + added.length + " parcel(s). Total now " + polygons.length + " parcel(s).");
  };

  /* --- Live snapshot for the React parcel list + popup --- */
  window.gisEarth = {
    radiusM: EARTH_RADIUS_M,
    areaSqM: geometryAreaSqM,
    lengthM: geometryLengthM,
  };

  window.gisLiveSnapshot = function () {
    var item = selectedIndex >= 0 ? polygons[selectedIndex] : null;
    var drawing = null;
    if (Array.isArray(operationPoints) && operationPoints.length && currentMode !== "select") {
      var pts = operationPoints.map(function (p) { return [p.lng, p.lat]; });
      drawing = { mode: currentMode, coordinates: pts,
        areaSqM: pts.length >= 3 ? ringAreaSqM(pts) : 0,
        lengthM: pathLengthM(pts, pts.length >= 3) };
    }
    var total = 0;
    polygons.forEach(function (p) { total += geometryAreaSqM(p.geometry); });
    return {
      mode: currentMode,
      features: polygons.map(function (p, i) {
        return {
          index: i,
          name: p.name || p.id || ("Feature " + (i + 1)),
          type: p.geometry && p.geometry.type,
          areaSqM: geometryAreaSqM(p.geometry),
          edited: editedFeatureObjects.has(p),
          featureId: p.id || "",
          attributes: p.attributes || {},
        };
      }),
      selectedIndex: selectedIndex,
      selected: item ? {
        name: item.name || item.id || ("Feature " + (selectedIndex + 1)),
        geometry: item.geometry,
        areaSqM: geometryAreaSqM(item.geometry),
        lengthM: geometryLengthM(item.geometry),
      } : null,
      drawing: drawing,
      totalAreaSqM: total,
    };
  };
})();
