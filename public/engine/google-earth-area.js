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

  /* --- Keep edit/draw vertex markers small (~4.5 px radius) and see-through at any zoom --- */
  var VERTEX_SCREEN_RADIUS_PX = 4.5;
  getVertexRadius = function () {
    if (!map) return 1.5;
    var zoom = Number(map.getZoom() || 18);
    var center = map.getCenter();
    var latRad = (center ? center.lat() : 20.59) * (Math.PI / 180);
    var metersPerPx = (156543.03392 * Math.cos(latRad)) / Math.pow(2, zoom);
    return Math.max(0.05, VERTEX_SCREEN_RADIUS_PX * metersPerPx);
  };

  function refreshVertexCircleRadii() {
    var r = getVertexRadius();
    if (Array.isArray(editVertices)) {
      editVertices.forEach(function (v) {
        if (v && typeof v.setRadius === "function") v.setRadius(r);
      });
    }
    if (Array.isArray(operationVertices)) {
      operationVertices.forEach(function (v) {
        if (v && typeof v.setRadius === "function") v.setRadius(r);
      });
    }
  }

  var originalCreateEditVertex = createEditVertex;
  createEditVertex = function () {
    var vertex = originalCreateEditVertex.apply(this, arguments);
    if (vertex && typeof vertex.setOptions === "function") {
      vertex.setOptions({ fillOpacity: 0.55, strokeWeight: 1.5 });
    }
    return vertex;
  };

  var observedNativeZoom = null;
  var waybackEmitTimer = null;

  function scheduleWaybackEmit() {
    if (waybackEmitTimer) clearTimeout(waybackEmitTimer);
    waybackEmitTimer = setTimeout(function () {
      waybackEmitTimer = null;
      if (typeof emitWaybackState === "function") emitWaybackState();
    }, 60);
  }

  var originalInitMap = initMap;
  initMap = function () {
    var res = originalInitMap.apply(this, arguments);
    if (map && typeof map.addListener === "function") {
      map.addListener("zoom_changed", function () {
        refreshVertexCircleRadii();
        observedNativeZoom = null;
        scheduleWaybackEmit();
      });
      if (typeof emitWaybackState === "function") emitWaybackState();
    }
    return res;
  };

  function resolveStatusLabel(attrs) {
    if (!attrs || typeof attrs !== "object") return "Pending";
    var keys = Object.keys(attrs);
    for (var i = 0; i < keys.length; i++) {
      var norm = keys[i].toLowerCase().replace(/[\s_-]+/g, "");
      if (norm === "status" || norm === "approvalstatus") {
        var val = String(attrs[keys[i]] || "").trim().toLowerCase();
        if (val === "approved") return "Approved";
        if (val === "not approved" || val === "not_approved" || val === "notapproved") return "Not Approved";
      }
    }
    return "Pending";
  }

  function ensureStatusOnPolygons() {
    if (!Array.isArray(polygons)) return;
    polygons.forEach(function (p) {
      if (!p || typeof p !== "object") return;
      if (!p.attributes || typeof p.attributes !== "object") p.attributes = {};
      var label = resolveStatusLabel(p.attributes);
      delete p.attributes["Approval Status"];
      delete p.attributes["Status"];
      p.attributes["status"] = label;
      if (typeof p.__mapVisible !== "boolean") p.__mapVisible = false;
    });
  }

  /* --- Render only parcels checked via checkbox (`__mapVisible === true`) --- */
  var originalRenderPolygon = renderPolygon;
  renderPolygon = function (item, index) {
    if (!item || !item.__mapVisible) return;
    return originalRenderPolygon.apply(this, arguments);
  };

  var originalSelectPolygon = selectPolygon;
  selectPolygon = function (index) {
    if (Array.isArray(polygons) && polygons[index]) {
      polygons[index].__mapVisible = true;
    }
    return originalSelectPolygon.apply(this, arguments);
  };

  var originalZoomAll = zoomAll;
  zoomAll = function () {
    if (!Array.isArray(polygons) || polygons.length === 0 || !map || typeof turf === "undefined") {
      return originalZoomAll.apply(this, arguments);
    }
    var visibleItems = polygons.filter(function (p) { return p && p.__mapVisible; });
    if (visibleItems.length === 0 || visibleItems.length === polygons.length) {
      return originalZoomAll.apply(this, arguments);
    }
    var bounds = new google.maps.LatLngBounds();
    var hasBounds = false;
    visibleItems.forEach(function (item) {
      if (!item.geometry || !item.geometry.coordinates || !item.geometry.coordinates.length) return;
      var bbox = turf.bbox(turf.feature(item.geometry));
      bounds.extend({ lat: bbox[1], lng: bbox[0] });
      bounds.extend({ lat: bbox[3], lng: bbox[2] });
      hasBounds = true;
    });
    if (hasBounds) {
      map.fitBounds(bounds);
    } else {
      return originalZoomAll.apply(this, arguments);
    }
  };

  window.gisSetParcelVisible = function (index, visible, selectToo) {
    if (!Array.isArray(polygons) || !polygons[index]) return false;
    polygons[index].__mapVisible = !!visible;
    if (!visible && selectedIndex === index) {
      deselectPolygon();
      return true;
    }
    if (visible && selectToo) {
      return selectPolygon(index);
    }
    renderPolygons();
    createPolygonList();
    updateToolbar();
    return true;
  };

  window.gisSetParcelsVisible = function (indices, visible) {
    if (!Array.isArray(polygons)) return false;
    var flag = !!visible;
    (indices || []).forEach(function (idx) {
      if (polygons[idx]) polygons[idx].__mapVisible = flag;
    });
    if (!flag && selectedIndex >= 0 && (!polygons[selectedIndex] || !polygons[selectedIndex].__mapVisible)) {
      deselectPolygon();
      return true;
    }
    renderPolygons();
    createPolygonList();
    updateToolbar();
    if (flag) zoomAll();
    return true;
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
      var out = originalLoadKML(text, options);
      ensureStatusOnPolygons();
      return out;
    }
    var kept = polygons.slice();
    var keptEdited = kept.filter(function (p) { return editedFeatureObjects.has(p); });
    originalLoadKML(text, options); // clears the map, then loads the new file
    var added = polygons;
    polygons = kept.concat(added);
    keptEdited.forEach(function (p) { editedFeatureObjects.add(p); });
    ensureStatusOnPolygons();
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

  /** Loads raw KML XML text directly into the engine (used for GCS bucket files). */
  window.gisLoadKMLText = function (kmlText, fileName, mode) {
    if (typeof kmlText !== "string" || !kmlText.trim()) {
      throw new Error("KML content is empty.");
    }
    window.gisUploadMode = mode === "add" ? "add" : "replace";
    loadKML(kmlText, {
      reprojectTo: "EPSG:4326",
      sourceFileName: fileName || "project.kml",
    });
  };

  /** Updates a parcel's approval status in its KML attributes (`status`) so it persists inside the KML file. */
  window.gisSetParcelApprovalStatus = function (index, status) {
    if (!Array.isArray(polygons) || !polygons[index]) return false;
    var item = polygons[index];
    if (!item.attributes || typeof item.attributes !== "object") {
      item.attributes = {};
    }
    var label = "Pending";
    if (status === "approved") label = "Approved";
    else if (status === "not_approved") label = "Not Approved";
    delete item.attributes["Approval Status"];
    delete item.attributes["Status"];
    item.attributes["status"] = label;
    return true;
  };

  /**
   * Generates the exact export KML XML string without triggering a browser file download.
   * Pass `onlyIndex` (>= 0) to export a single parcel; omit to export the complete KML.
   */
  window.gisExportKMLString = function (onlyIndex) {
    if (!Array.isArray(polygons) || polygons.length === 0) {
      throw new Error("No feature data available to save.");
    }

    var singleMode = typeof onlyIndex === "number" && onlyIndex >= 0;
    if (singleMode && !polygons[onlyIndex]) {
      throw new Error("Selected parcel not found.");
    }

    recalculateAllAreaAfter();
    syncAllProjectedGeometry();

    var docTitle = singleMode
      ? escapeXML(polygons[onlyIndex].name || polygons[onlyIndex].id || ("Feature_" + (onlyIndex + 1)))
      : "Updated_KML";

    var exportInfo = getExportProjectionMetadata();
    var kml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<kml xmlns="http://www.opengis.com/kml/2.2">\n' +
      "<Document>\n" +
      "<name>" + docTitle + "</name>\n" +
      "<ExtendedData>\n" +
      '<Data name="coordinateSystem"><value>' + escapeXML(exportInfo.label) + "</value></Data>\n" +
      '<Data name="epsg"><value>' + escapeXML(exportInfo.epsg) + "</value></Data>\n" +
      '<Data name="coordinateProjection"><value>EPSG:4326</value></Data>\n' +
      '<Data name="workingCoordinateSystem"><value>' + escapeXML(exportInfo.label) + "</value></Data>\n" +
      "</ExtendedData>\n" +
      '<Style id="outlineOnly">\n' +
      "    <LineStyle>\n" +
      "        <color>ff0000ff</color>\n" +
      "        <width>4</width>\n" +
      "    </LineStyle>\n" +
      "    <PolyStyle>\n" +
      "        <fill>0</fill>\n" +
      "        <outline>1</outline>\n" +
      "    </PolyStyle>\n" +
      "</Style>\n";

    var exportedCount = 0;
    polygons.forEach(function (item, index) {
      if (singleMode && index !== onlyIndex) return;
      if (!item || !item.geometry) return;
      var geometry = JSON.parse(JSON.stringify(item.geometry));
      if (["Polygon", "MultiPolygon", "LineString", "Point"].indexOf(geometry.type) === -1) return;
      if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) return;

      var geometryKML = geometryToKML(geometry);
      if (!geometryKML || !geometryKML.trim()) return;

      var polygonName = item.name || item.id || ("Feature " + (index + 1));
      var areaMeta = featureAreaMetadata(item);
      var sourceAttributes = item.attributes || {};
      var statusLabel = resolveStatusLabel(sourceAttributes);
      var orderedAttributeNames = Object.keys(sourceAttributes).filter(function (key) {
        var norm = key.toLowerCase().replace(/[\s_-]+/g, "");
        return norm !== "areabefore" && norm !== "areaafter" && norm !== "status" && norm !== "approvalstatus";
      });
      orderedAttributeNames.push("status", "Area Before", "Area After");

      var exportAttributes = Object.assign({}, sourceAttributes, {
        status: statusLabel,
        "Area Before": areaMeta.before,
        "Area After": areaMeta.after,
      });

      var extendedDataKML = orderedAttributeNames
        .map(function (key) {
          var rawValue = exportAttributes[key];
          var value = rawValue === null || rawValue === undefined ? "" : String(rawValue);
          return '<Data name="' + escapeXML(key) + '"><value>' + escapeXML(value) + "</value></Data>\n";
        })
        .join("");

      kml +=
        "<Placemark>\n" +
        "<name>" + escapeXML(polygonName) + "</name>\n" +
        "<ExtendedData>\n" + extendedDataKML + "</ExtendedData>\n" +
        "<styleUrl>#outlineOnly</styleUrl>\n" +
        geometryKML +
        "</Placemark>\n";
      exportedCount++;
    });

    if (exportedCount === 0) {
      throw new Error("Nothing could be saved. The feature geometry is empty or invalid.");
    }

    kml += "</Document>\n</kml>";
    return { kml: kml, exportedCount: exportedCount };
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
          visible: !!p.__mapVisible,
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

  /* --- Edit history event emitter (wraps engine commits without modifying legacy-engine.js) --- */
  function extractParcelId(p) {
    if (!p) return "";
    var attrs = p.attributes || {};
    var keys = Object.keys(attrs);
    for (var i = 0; i < keys.length; i++) {
      var norm = keys[i].toLowerCase().replace(/[\s_.\-:/()]+/g, "");
      if (/^(parcelid|landparcelid|plotid|khasrano|surveyno|lpno|lpid)$/.test(norm)) {
        return String(attrs[keys[i]] || "");
      }
    }
    return p.id || "";
  }

  function fmtHa(sqM) {
    return (Number(sqM || 0) / 10000).toFixed(4) + " ha";
  }

  function emitHistory(detail) {
    try {
      window.dispatchEvent(new CustomEvent("gis:history", { detail: detail }));
    } catch (e) {
      // Ignore if CustomEvent unavailable
    }
  }

  var MODE_TO_ACTION = {
    draw: { type: "draw", label: "Drew new polygon" },
    drawLine: { type: "draw_line", label: "Drew new polyline" },
    drawPoint: { type: "draw_point", label: "Added point" },
    clip: { type: "clip", label: "Clipped parcel" },
    split: { type: "split", label: "Split parcel" },
    merge: { type: "merge", label: "Merged parcels" },
    edit: { type: "edit", label: "Edited parcel vertices" },
    addVertex: { type: "edit", label: "Added vertex & edited parcel" },
    deleteVertex: { type: "edit", label: "Deleted vertex & edited parcel" },
  };

  var origFinishOperation = finishOperation;
  finishOperation = function () {
    var modeBefore = currentMode;
    var countBefore = Array.isArray(polygons) ? polygons.length : 0;
    var undoBefore = Array.isArray(undoStack) ? undoStack.length : 0;
    var idxBefore = selectedIndex;
    var itemBefore = idxBefore >= 0 && polygons[idxBefore] ? polygons[idxBefore] : null;
    var nameBefore = itemBefore ? (itemBefore.name || itemBefore.id || ("Feature " + (idxBefore + 1))) : "";
    var parcelIdBefore = extractParcelId(itemBefore);
    var areaBefore = itemBefore ? geometryAreaSqM(itemBefore.geometry) : 0;

    var res = origFinishOperation.apply(this, arguments);

    var countAfter = Array.isArray(polygons) ? polygons.length : 0;
    var undoAfter = Array.isArray(undoStack) ? undoStack.length : 0;
    var itemAfter = selectedIndex >= 0 && polygons[selectedIndex]
      ? polygons[selectedIndex]
      : (countAfter > countBefore ? polygons[countAfter - 1] : null);
    var areaAfter = itemAfter ? geometryAreaSqM(itemAfter.geometry) : 0;
    var committed = undoAfter !== undoBefore || countAfter !== countBefore ||
      (itemBefore && itemAfter && Math.abs(areaAfter - areaBefore) > 1e-4) ||
      (modeBefore !== "select" && currentMode === "select");

    if (committed && modeBefore && modeBefore !== "select") {
      // Newly drawn/split/merged/clipped features have undefined __mapVisible -> show them on map
      if (Array.isArray(polygons)) {
        var didReveal = false;
        polygons.forEach(function (p) {
          if (p && typeof p.__mapVisible !== "boolean") {
            p.__mapVisible = true;
            didReveal = true;
          }
        });
        if (itemAfter && !itemAfter.__mapVisible) {
          itemAfter.__mapVisible = true;
          didReveal = true;
        }
        if (didReveal) renderPolygons();
      }
      var meta = MODE_TO_ACTION[modeBefore] || { type: modeBefore, label: "Modified parcel (" + modeBefore + ")" };
      var targetName = (itemAfter && (itemAfter.name || itemAfter.id)) || nameBefore || ("Feature " + countAfter);
      var targetParcelId = extractParcelId(itemAfter) || parcelIdBefore;
      var beforeVal = modeBefore === "draw" || modeBefore === "drawLine" || modeBefore === "drawPoint"
        ? (countBefore + " parcel(s)")
        : fmtHa(areaBefore);
      var afterVal = (modeBefore === "split" || modeBefore === "merge")
        ? (countAfter + " parcel(s)")
        : fmtHa(areaAfter);

      emitHistory({
        actionType: meta.type,
        parcelName: targetName,
        parcelId: targetParcelId,
        beforeValue: beforeVal,
        afterValue: afterVal,
        details: meta.label + (targetName ? ": " + targetName : ""),
      });
    }
    return res;
  };

  var origDeleteSelected = deleteSelected;
  deleteSelected = function () {
    var idxBefore = selectedIndex;
    var countBefore = Array.isArray(polygons) ? polygons.length : 0;
    var itemBefore = idxBefore >= 0 && polygons[idxBefore] ? polygons[idxBefore] : null;
    var nameBefore = itemBefore ? (itemBefore.name || itemBefore.id || ("Feature " + (idxBefore + 1))) : "";
    var parcelIdBefore = extractParcelId(itemBefore);
    var areaBefore = itemBefore ? geometryAreaSqM(itemBefore.geometry) : 0;

    var res = origDeleteSelected.apply(this, arguments);

    var countAfter = Array.isArray(polygons) ? polygons.length : 0;
    if (countAfter < countBefore) {
      emitHistory({
        actionType: "delete_parcel",
        parcelName: nameBefore,
        parcelId: parcelIdBefore,
        beforeValue: fmtHa(areaBefore),
        afterValue: "Deleted",
        details: "Deleted parcel: " + nameBefore,
      });
    }
    return res;
  };

  var origUndoAction = undoAction;
  undoAction = function () {
    var undoBefore = Array.isArray(undoStack) ? undoStack.length : 0;
    var res = origUndoAction.apply(this, arguments);
    var undoAfter = Array.isArray(undoStack) ? undoStack.length : 0;
    if (undoAfter < undoBefore) {
      emitHistory({
        actionType: "undo",
        parcelName: "",
        parcelId: "",
        beforeValue: "",
        afterValue: (Array.isArray(polygons) ? polygons.length : 0) + " parcel(s)",
        details: "Undid last GIS edit",
      });
    }
    return res;
  };

  var origRedoAction = redoAction;
  redoAction = function () {
    var redoBefore = Array.isArray(redoStack) ? redoStack.length : 0;
    var res = origRedoAction.apply(this, arguments);
    var redoAfter = Array.isArray(redoStack) ? redoStack.length : 0;
    if (redoAfter < redoBefore) {
      emitHistory({
        actionType: "redo",
        parcelName: "",
        parcelId: "",
        beforeValue: "",
        afterValue: (Array.isArray(polygons) ? polygons.length : 0) + " parcel(s)",
        details: "Redid GIS edit",
      });
    }
    return res;
  };

  var origPolylineToPolygon = activatePolylineToPolygon;
  activatePolylineToPolygon = function () {
    var undoBefore = Array.isArray(undoStack) ? undoStack.length : 0;
    var itemBefore = selectedIndex >= 0 && polygons[selectedIndex] ? polygons[selectedIndex] : null;
    var nameBefore = itemBefore ? (itemBefore.name || itemBefore.id || "") : "";
    var parcelIdBefore = extractParcelId(itemBefore);

    var res = origPolylineToPolygon.apply(this, arguments);

    var undoAfter = Array.isArray(undoStack) ? undoStack.length : 0;
    if (undoAfter > undoBefore) {
      var itemAfter = selectedIndex >= 0 && polygons[selectedIndex] ? polygons[selectedIndex] : null;
      emitHistory({
        actionType: "polyline_to_polygon",
        parcelName: nameBefore,
        parcelId: parcelIdBefore,
        beforeValue: "Polyline",
        afterValue: itemAfter ? fmtHa(geometryAreaSqM(itemAfter.geometry)) : "Polygon",
        details: "Converted polyline to polygon: " + nameBefore,
      });
    }
    return res;
  };

  /* --- Overzoom-capable Esri Wayback MapType (prevents 404 disappearing at high/low zooms) --- */
  var MAX_WAYBACK_PROBE_ZOOM = 19;
  var WAYBACK_TILE_CACHE_LIMIT = 180;
  var WAYBACK_FAILED_LIMIT = 2500;

  if (typeof createWaybackMapType === "function") {
    createWaybackMapType = function (layer) {
      var template = getWaybackResourceTemplate(layer)
        .replace("{TileMatrixSet}", "GoogleMapsCompatible")
        .replace("{tileMatrixSet}", "GoogleMapsCompatible")
        .replace("{level}", "{z}")
        .replace("{row}", "{y}")
        .replace("{col}", "{x}")
        .replace("{TileMatrix}", "{z}")
        .replace("{TileRow}", "{y}")
        .replace("{TileCol}", "{x}");

      var loadedImages = new Map();
      var pendingLoads = new Map();
      var failedKeys = new Set();
      observedNativeZoom = null;

      function rememberImage(key, img) {
        if (loadedImages.has(key)) loadedImages.delete(key);
        loadedImages.set(key, img);
        while (loadedImages.size > WAYBACK_TILE_CACHE_LIMIT) {
          var oldest = loadedImages.keys().next().value;
          loadedImages.delete(oldest);
        }
      }

      function rememberFailure(key) {
        if (failedKeys.size >= WAYBACK_FAILED_LIMIT) failedKeys.clear();
        failedKeys.add(key);
      }

      function tileUrl(z, px, py) {
        return template
          .replaceAll("{z}", String(z))
          .replaceAll("{x}", String(px))
          .replaceAll("{y}", String(py));
      }

      function loadImage(z, px, py) {
        var key = z + "/" + px + "/" + py;
        if (loadedImages.has(key)) return Promise.resolve(loadedImages.get(key));
        if (failedKeys.has(key)) return Promise.resolve(null);
        if (pendingLoads.has(key)) return pendingLoads.get(key);

        var promise = new Promise(function (resolve) {
          var img = new Image();
          img.decoding = "async";
          img.onload = function () {
            pendingLoads.delete(key);
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              rememberImage(key, img);
              resolve(img);
            } else {
              rememberFailure(key);
              resolve(null);
            }
          };
          img.onerror = function () {
            pendingLoads.delete(key);
            rememberFailure(key);
            resolve(null);
          };
          img.src = tileUrl(z, px, py);
        });
        pendingLoads.set(key, promise);
        return promise;
      }

      function drawSubTile(ctx, img, targetZoom, srcZoom, x, y, px, py) {
        var dz = targetZoom - srcZoom;
        var factor = Math.pow(2, dz);
        var subSize = 256 / factor;
        var sx = (x - px * factor) * subSize;
        var sy = (y - py * factor) * subSize;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, 256, 256);
        ctx.drawImage(img, sx, sy, subSize, subSize, 0, 0, 256, 256);
      }

      function parentCoords(x, y, targetZoom, srcZoom) {
        var dz = targetZoom - srcZoom;
        var factor = Math.pow(2, dz);
        return {
          px: Math.floor(x / factor),
          py: Math.floor(y / factor),
        };
      }

      function noteObservedZoom(targetZoom, srcZoom) {
        if (!map || Number(map.getZoom()) !== targetZoom) return;
        if (observedNativeZoom === null || srcZoom > observedNativeZoom) {
          observedNativeZoom = srcZoom;
          scheduleWaybackEmit();
        }
      }

      return {
        tileSize: new google.maps.Size(256, 256),
        minZoom: 0,
        maxZoom: typeof MAX_SHARED_IMAGERY_ZOOM === "number" ? MAX_SHARED_IMAGERY_ZOOM : 23,
        name: "Esri Wayback",
        alt: layer && layer.title ? layer.title : "Esri Wayback",
        getTile: function (coord, zoom, ownerDocument) {
          var div = ownerDocument.createElement("div");
          div.style.width = "256px";
          div.style.height = "256px";
          div.style.overflow = "hidden";
          div.style.position = "relative";
          div.style.pointerEvents = "none";

          var scale = Math.pow(2, zoom);
          if (zoom < 0 || coord.y < 0 || coord.y >= scale) {
            return div;
          }

          var x = ((coord.x % scale) + scale) % scale;
          var y = coord.y;

          var canvas = ownerDocument.createElement("canvas");
          canvas.width = 256;
          canvas.height = 256;
          canvas.style.width = "256px";
          canvas.style.height = "256px";
          canvas.style.display = "block";
          div.appendChild(canvas);

          var ctx = canvas.getContext("2d");
          if (!ctx) return div;

          div.__waybackCancelled = false;

          var startZoom = Math.min(zoom, MAX_WAYBACK_PROBE_ZOOM);
          var minFallback = Math.max(0, startZoom - 6);

          // Draw best cached ancestor synchronously so zoom transitions never flash blank.
          var cachedZoom = -1;
          for (var cz = startZoom; cz >= minFallback; cz--) {
            var cp = parentCoords(x, y, zoom, cz);
            var cKey = cz + "/" + cp.px + "/" + cp.py;
            if (loadedImages.has(cKey)) {
              drawSubTile(ctx, loadedImages.get(cKey), zoom, cz, x, y, cp.px, cp.py);
              cachedZoom = cz;
              noteObservedZoom(zoom, cz);
              break;
            }
          }

          if (cachedZoom === startZoom) {
            return div;
          }

          // Probe from highest likely zoom down until a native tile loads (stop at cachedZoom if lower).
          (function probe(tryZ) {
            if (div.__waybackCancelled || tryZ < minFallback || tryZ <= cachedZoom) return;
            var p = parentCoords(x, y, zoom, tryZ);
            loadImage(tryZ, p.px, p.py).then(function (img) {
              if (div.__waybackCancelled) return;
              if (img) {
                drawSubTile(ctx, img, zoom, tryZ, x, y, p.px, p.py);
                noteObservedZoom(zoom, tryZ);
                return;
              }
              probe(tryZ - 1);
            });
          })(startZoom);

          return div;
        },
        releaseTile: function (tile) {
          if (tile) tile.__waybackCancelled = true;
        },
      };
    };
  }

  /* --- Google Earth-style Wayback snapshot, event bridge, and timeline helpers --- */
  function buildWaybackState() {
    var layers = Array.isArray(waybackLayers)
      ? waybackLayers.map(function (l, i) {
          return {
            index: i,
            year: Number(l.year) || 0,
            month: Number(l.month) || 0,
            day: Number(l.day) || 0,
            title: String(l.title || l.year || ""),
            identifier: String(l.identifier || ""),
          };
        })
      : [];
    var statusEl = document.getElementById("waybackStatus");
    var statusText = statusEl ? (statusEl.textContent || "").trim() : "";
    var lower = statusText.toLowerCase();
    var currentMapZoom = map && typeof map.getZoom === "function" ? Number(map.getZoom()) : null;
    var center = map && typeof map.getCenter === "function" ? map.getCenter() : null;
    var latRad = (center ? center.lat() : 20.59) * (Math.PI / 180);
    var mpp = currentMapZoom !== null
      ? Number(((156543.03392 * Math.cos(latRad)) / Math.pow(2, currentMapZoom)).toFixed(2))
      : null;
    var selectedIdx = typeof waybackSelectedIndex === "number" ? waybackSelectedIndex : -1;
    return {
      layers: layers,
      selectedIndex: selectedIdx,
      statusText: statusText,
      loading: lower.indexOf("loading") !== -1,
      error: lower.indexOf("could not be loaded") !== -1 || lower.indexOf("no yearly") !== -1,
      mapZoom: currentMapZoom,
      nativeZoom: selectedIdx >= 0 ? observedNativeZoom : null,
      metersPerPx: mpp,
    };
  }

  function emitWaybackState() {
    var detail = buildWaybackState();
    window.__gisWaybackState = detail;
    window.dispatchEvent(new CustomEvent("gis:wayback", { detail: detail }));
  }

  var origUpdateWaybackControls = typeof updateWaybackControls === "function" ? updateWaybackControls : null;
  if (origUpdateWaybackControls) {
    updateWaybackControls = function () {
      var res = origUpdateWaybackControls.apply(this, arguments);
      emitWaybackState();
      return res;
    };
  }

  var origLoadEsriWayback = typeof loadEsriWayback === "function" ? loadEsriWayback : null;
  if (origLoadEsriWayback) {
    loadEsriWayback = function () {
      var res = origLoadEsriWayback.apply(this, arguments);
      emitWaybackState();
      var statusEl = document.getElementById("waybackStatus");
      if (statusEl && statusEl.dataset.waybackObserved !== "1" && typeof MutationObserver === "function") {
        statusEl.dataset.waybackObserved = "1";
        new MutationObserver(function () {
          emitWaybackState();
        }).observe(statusEl, { childList: true, characterData: true, subtree: true });
      }
      return res;
    };
  }

  window.gisWaybackSnapshot = function () {
    return buildWaybackState();
  };

  window.gisSelectWayback = function (index) {
    var idx = Number(index);
    if (!Array.isArray(waybackLayers) || !waybackLayers.length) return;
    if (!Number.isInteger(idx) || idx < 0 || idx >= waybackLayers.length) {
      if (typeof clearWaybackImagery === "function") clearWaybackImagery();
      return;
    }
    if (typeof selectWaybackIndex === "function") selectWaybackIndex(idx);
  };

  window.gisStepWayback = function (direction) {
    if (!Array.isArray(waybackLayers) || !waybackLayers.length) return;
    var dir = Number(direction) >= 0 ? 1 : -1;
    var cur = typeof waybackSelectedIndex === "number" ? waybackSelectedIndex : -1;
    if (cur < 0) {
      // From Live satellite: Older steps to newest historical year; Newer stays on Live.
      if (dir < 0 && typeof selectWaybackIndex === "function") {
        selectWaybackIndex(waybackLayers.length - 1);
      }
      return;
    }
    var next = cur + dir;
    if (next < 0) next = 0;
    if (next >= waybackLayers.length) {
      // Stepping newer past the latest Wayback release returns to Live Google Satellite.
      if (typeof clearWaybackImagery === "function") clearWaybackImagery();
      return;
    }
    if (typeof selectWaybackIndex === "function") selectWaybackIndex(next);
  };
})();
