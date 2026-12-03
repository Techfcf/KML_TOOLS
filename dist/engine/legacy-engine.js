

/* =========================================================
   GLOBAL VARIABLES
========================================================= */

let map;


/* =========================================================
   ESRI WAYBACK (ADDITIONAL OVERLAY ONLY)
========================================================= */

const WAYBACK_WMTS_CAPABILITIES =
    "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/WMTSCapabilities.xml";

const MAX_SHARED_IMAGERY_ZOOM = 23; // Shared native tile ceiling: Esri Wayback WMTS commonly provides levels 0-23

let waybackLayers = [];
let waybackOverlay = null;
let waybackOverlayIndex = -1;
let waybackSelectedIndex = -1;


/* =========================================================
   ESRI WAYBACK HISTORICAL IMAGERY

   IMPORTANT:
   - Google Satellite basemap above is never changed.
   - Wayback is added/removed only through overlayMapTypes.
   - Exactly one release per year is selected when available.
   - Preference is given to Apr-Jun imagery; if unavailable,
     the closest available release to mid-year is used.
========================================================= */

function parseWaybackDate(title) {

    const match = String(title || "")
        .match(/(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})/);

    if (!match)
        return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    const date = new Date(Date.UTC(year, month - 1, day));

    if (Number.isNaN(date.getTime()))
        return null;

    return { year, month, day, date };
}


function chooseWaybackReleases(layers) {

    const parsed = layers
        .map(layer => {

            const parsedDate = parseWaybackDate(layer.title);

            if (!parsedDate)
                return null;

            return {
                ...layer,
                ...parsedDate
            };
        })
        .filter(Boolean);

    const byYear = new Map();

    parsed.forEach(item => {

        if (!byYear.has(item.year))
            byYear.set(item.year, []);

        byYear.get(item.year).push(item);
    });

    const result = [];

    [...byYear.keys()].sort((a, b) => a - b).forEach(year => {

        const yearLayers = byYear.get(year)
            .sort((a, b) => a.date - b.date);

        /*
           One imagery release per year.

           Preferred window: April, May or June.
           Within that window, choose the release closest to
           31 May so the yearly timeline favors spring/early
           summer imagery rather than the December/January
           releases that were causing the previous timeline to
           become winter-heavy.

           If Apr-Jun has no release, fall back to the release
           closest to 30 June from anywhere in that year.
        */

        const preferred = yearLayers.filter(
            item => item.month >= 4 && item.month <= 6
        );

        const targetPreferred = Date.UTC(year, 4, 31);
        const targetFallback = Date.UTC(year, 5, 30);

        const closestTo = (items, target) => {

            if (!items.length)
                return null;

            return items.reduce((best, item) => {

                if (!best)
                    return item;

                return Math.abs(item.date.getTime() - target) <
                    Math.abs(best.date.getTime() - target)
                    ? item
                    : best;
            }, null);
        };

        const selected = closestTo(
            preferred,
            targetPreferred
        ) || closestTo(
            yearLayers,
            targetFallback
        );

        if (selected)
            result.push(selected);
    });

    return result.sort((a, b) => a.date - b.date);
}


function getWaybackResourceTemplate(layer) {

    if (layer.resourceUrl)
        return layer.resourceUrl;

    return "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/GoogleMapsCompatible/MapServer/tile/45134/{level}/{row}/{col}";
}


function loadEsriWayback() {

    const status = document.getElementById("waybackStatus");

    if (status)
        status.textContent = "Loading available Esri Wayback imagery...";

    fetch(WAYBACK_WMTS_CAPABILITIES)
        .then(response => {

            if (!response.ok)
                throw new Error("Wayback capabilities request failed: " + response.status);

            return response.text();
        })
        .then(xmlText => {

            const xml = new DOMParser().parseFromString(xmlText, "text/xml");

            if (xml.querySelector("parsererror"))
                throw new Error("Invalid Wayback capabilities response.");

            const layerNodes = [...xml.querySelectorAll("Layer")];

            const parsed = layerNodes.map(node => {

                const title = node.querySelector(":scope > Title")?.textContent?.trim() || "";
                const identifier = node.querySelector(":scope > Identifier")?.textContent?.trim() || "";
                const resourceNode = node.querySelector('ResourceURL[resourceType="tile"]');

                return {
                    title,
                    identifier,
                    resourceUrl: resourceNode?.getAttribute("template") || ""
                };
            }).filter(item => item.identifier && item.title);

            waybackLayers = chooseWaybackReleases(parsed);

            const slider = document.getElementById("waybackSlider");

            if (!waybackLayers.length) {

                if (slider)
                    slider.disabled = true;

                if (status)
                    status.textContent = "No yearly Wayback releases were found.";

                return;
            }

            if (slider) {
                slider.min = "0";
                slider.max = String(waybackLayers.length - 1);
                slider.value = "0";
                slider.disabled = false;
            }

            if (status)
                status.textContent =
                    waybackLayers.length +
                    " yearly historical releases loaded. Google Satellite remains unchanged underneath.";

            updateWaybackControls();
        })
        .catch(error => {

            console.error("Esri Wayback:", error);

            if (status)
                status.textContent =
                    "Esri Wayback could not be loaded. Google Satellite remains available.";
        });
}


function createWaybackMapType(layer) {

    const template = getWaybackResourceTemplate(layer)
        .replace("{TileMatrixSet}", "GoogleMapsCompatible")
        .replace("{tileMatrixSet}", "GoogleMapsCompatible")
        .replace("{level}", "{z}")
        .replace("{row}", "{y}")
        .replace("{col}", "{x}")
        .replace("{TileMatrix}", "{z}")
        .replace("{TileRow}", "{y}")
        .replace("{TileCol}", "{x}");

    return new google.maps.ImageMapType({

        tileSize: new google.maps.Size(256, 256),

        maxZoom: MAX_SHARED_IMAGERY_ZOOM,

        name: "Esri Wayback",

        alt: layer.title,

        isPng: false,

        getTileUrl: function(coord, zoom) {

            const scale = 1 << zoom;

            if (coord.y < 0 || coord.y >= scale)
                return null;

            let x = coord.x % scale;

            if (x < 0)
                x += scale;

            return template
                .replaceAll("{z}", String(zoom))
                .replaceAll("{x}", String(x))
                .replaceAll("{y}", String(coord.y));
        }
    });
}


function removeWaybackOverlay() {

    if (!map || waybackOverlayIndex < 0)
        return;

    map.overlayMapTypes.removeAt(waybackOverlayIndex);

    waybackOverlay = null;
    waybackOverlayIndex = -1;
}


function selectWaybackIndex(value) {

    const index = Number(value);

    if (!Number.isInteger(index) || !waybackLayers[index])
        return;

    waybackSelectedIndex = index;

    removeWaybackOverlay();

    waybackOverlay = createWaybackMapType(waybackLayers[index]);
    waybackOverlayIndex = map.overlayMapTypes.getLength();

    map.overlayMapTypes.push(waybackOverlay);

    updateWaybackControls();
}


function previewWaybackIndex(value) {

    const index = Number(value);

    if (!waybackLayers[index])
        return;

    const date = document.getElementById("waybackDate");

    if (date)
        date.textContent = waybackLayers[index].title;
}


function stepWayback(direction) {

    if (!waybackLayers.length)
        return;

    let index = waybackSelectedIndex;

    if (index < 0)
        index = direction > 0 ? 0 : waybackLayers.length - 1;
    else
        index += direction;

    index = Math.max(0, Math.min(waybackLayers.length - 1, index));

    const slider = document.getElementById("waybackSlider");

    if (slider)
        slider.value = String(index);

    selectWaybackIndex(index);
}


function updateWaybackControls() {

    const slider = document.getElementById("waybackSlider");
    const date = document.getElementById("waybackDate");
    const older = document.getElementById("waybackOlder");
    const newer = document.getElementById("waybackNewer");

    if (waybackSelectedIndex < 0) {

        if (date)
            date.textContent = "Current Google Satellite";

        if (older)
            older.disabled = false;

        if (newer)
            newer.disabled = !waybackLayers.length;

        return;
    }

    if (slider)
        slider.value = String(waybackSelectedIndex);

    if (date)
        date.textContent = waybackLayers[waybackSelectedIndex].title;

    if (older)
        older.disabled = waybackSelectedIndex <= 0;

    if (newer)
        newer.disabled = waybackSelectedIndex >= waybackLayers.length - 1;
}


function clearWaybackImagery() {

    removeWaybackOverlay();
    waybackSelectedIndex = -1;
    updateWaybackControls();
}







/* =========================================================
   KML DATA
========================================================= */

let polygons = [];
// UI-only tracking: features are classified as Edited only after Finish Edit.
let editedFeatureObjects = new WeakSet();

// Mark a surviving feature as Edited only after its operation is committed
// with the Finish action. The list is rebuilt from this object identity set.
function markFeatureEdited(item) {
    if (item && typeof item === "object") {
        editedFeatureObjects.add(item);
    }
}

let renderedPolygons = [];

let selectedIndex = -1;
let featureInfoWindow = null;


/* =========================================================
   MERGE SELECTION
========================================================= */

let mergeSelectedIndices = [];


/* =========================================================
   OPERATION STATE

   select
   draw
   clip
   split
   edit
========================================================= */

let currentMode = "select";


/* =========================================================
   VERTEX SNAPPING

   When enabled, new/draggable vertices snap to nearby
   existing vertices.  The tolerance is screen-based so the
   snapping behavior remains practical at different zoom levels.
========================================================= */

let snappingEnabled = false;
const SNAP_PIXEL_TOLERANCE = 14;

function toggleSnapping() {
    snappingEnabled = !snappingEnabled;

    const button = document.getElementById("snappingTool");
    if (button) {
        button.textContent = snappingEnabled
            ? "🧲 Snapping: ON"
            : "🧲 Snapping: OFF";
        button.classList.toggle("active", snappingEnabled);
    }

    setStatus(
        snappingEnabled
            ? "Snapping ON. Vertices will snap to nearby vertices during geometric work."
            : "Snapping OFF."
    );
}

function snapLatLng(latLng, options) {
    if (!snappingEnabled || !latLng || !map) return latLng;

    options = options || {};

    const zoom = Number(map.getZoom()) || 5;
    const latitude = latLng.lat();
    const metersPerPixel =
        156543.03392 * Math.cos(latitude * Math.PI / 180) / Math.pow(2, zoom);
    const toleranceMeters = Math.max(0.5, metersPerPixel * SNAP_PIXEL_TOLERANCE);

    let best = null;

    function consider(coord, source, index, polygonIndex, ringIndex) {
        if (!Array.isArray(coord) || coord.length < 2) return;

        const lng = Number(coord[0]);
        const lat = Number(coord[1]);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

        if (source === "operation" && index === options.excludeOperationIndex) return;

        if (options.excludeEditRef) {
            const ref = options.excludeEditRef;
            if (ref.kind === "line" && ref.vertexIndex === index) return;
            if (ref.kind === "point") return;
            if (ref.kind === "ring" &&
                ref.polygonIndex === polygonIndex &&
                ref.ringIndex === ringIndex &&
                ref.vertexIndex === index) return;
        }

        const distance = google.maps.geometry && google.maps.geometry.spherical
            ? google.maps.geometry.spherical.computeDistanceBetween(
                latLng,
                new google.maps.LatLng(lat, lng)
            )
            : Math.hypot(
                (lng - latLng.lng()) * 111320 * Math.cos(latitude * Math.PI / 180),
                (lat - latitude) * 110540
            );

        if (distance <= toleranceMeters && (!best || distance < best.distance)) {
            best = { lat: lat, lng: lng, distance: distance };
        }
    }

    polygons.forEach(function(item, polygonIndex) {
        if (!item || !item.geometry) return;
        const geometry = item.geometry;

        if (geometry.type === "Polygon") {
            geometry.coordinates.forEach(function(ring, ringIndex) {
                ring.forEach(function(coord, index) {
                    consider(coord, "geometry", index, 0, ringIndex);
                });
            });
        } else if (geometry.type === "MultiPolygon") {
            geometry.coordinates.forEach(function(poly, pIndex) {
                poly.forEach(function(ring, ringIndex) {
                    ring.forEach(function(coord, index) {
                        consider(coord, "geometry", index, pIndex, ringIndex);
                    });
                });
            });
        } else if (geometry.type === "LineString") {
            geometry.coordinates.forEach(function(coord, index) {
                consider(coord, "geometry", index, 0, 0);
            });
        } else if (geometry.type === "Point") {
            consider(geometry.coordinates, "geometry", 0, 0, 0);
        }
    });

    if (Array.isArray(operationPoints)) {
        operationPoints.forEach(function(point, index) {
            consider([point.lng, point.lat], "operation", index, 0, 0);
        });
    }

    if (best) {
        return new google.maps.LatLng(best.lat, best.lng);
    }

    return latLng;
}


/* =========================================================
   DRAWING / CLIPPING
========================================================= */

let operationPoints = [];

let operationPolyline = null;

let operationPreviewPolygon = null;

let operationVertices = [];

let mapClickListener = null;


/* =========================================================
   EDIT MODE
========================================================= */

let editVertices = [];

let editVertexRefs = [];

let vertexEditMode = "drag";

let editOriginalGeometry = null;


/* =========================================================
   UNDO / REDO HISTORY
========================================================= */

let undoStack = [];

let redoStack = [];


/* =========================================================
   GOOGLE MAP INITIALIZATION
========================================================= */

function initMap() {

    map =
        new google.maps.Map(
            document.getElementById(
                "map"
            ),
            {

                center: {

                    lat: 20.5937,

                    lng: 78.9629

                },

                zoom: 5,

                maxZoom: MAX_SHARED_IMAGERY_ZOOM,

                mapTypeId:
                    "satellite",

                streetViewControl:
                    false,

                fullscreenControl:
                    true,

                mapTypeControl:
                    true,

                zoomControl:
                    true,

                gestureHandling:
                    "greedy"

            }
        );


    setStatus(
        "Map ready. Upload a KML file."
    );

    loadEsriWayback();
    initializeCompactUi();
}


/* =========================================================
   STATUS
========================================================= */

function setStatus(message) {

    document
        .getElementById(
            "status"
        )
        .innerHTML =
        message;
}


/* =========================================================
   FILE UPLOAD
========================================================= */

function openKmlUpload() {
    const input = document.getElementById("kmlFile");
    if (input) input.click();
}

function readSelectedKmlFile(file) {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".kml")) {
        alert("Please select a KML file.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            // Normal KML upload: open the original WGS 84 geometry first.
            loadKML(e.target.result, {
                reprojectTo: "EPSG:4326",
                sourceFileName: file.name
            });
        } catch (error) {
            console.error(error);
            alert("KML reading error:\n" + error.message);
        }
    };
    reader.readAsText(file);
}

function updateReprojectControls(enabled) {
    const button = document.getElementById("reprojectKmlButton");
    const select = document.getElementById("reprojectProjectionSelect");
    if (button) button.disabled = !enabled;
    if (select) select.disabled = !enabled;
}

document.getElementById("kmlFile").addEventListener("change", function(event) {
    readSelectedKmlFile(event.target.files[0]);
    // Allow selecting the same KML again later.
    event.target.value = "";
});

function reprojectLoadedKml() {
    if (!Array.isArray(polygons) || polygons.length === 0) {
        alert("Please upload a KML file first.");
        return;
    }

    const targetProjection = reprojectProjection;
    const info = exportProjectionDefinitions[targetProjection];
    if (!info || targetProjection === "EPSG:4326") {
        alert("Please select a projected coordinate system before reprojection.");
        return;
    }

    try {
        registerProjectionDefinition(targetProjection);

        // Google Maps must continue to receive WGS 84 lon/lat coordinates.
        // The selected CRS becomes the working/export CRS for calculations,
        // area and Save. Each feature therefore retains its exact geographic
        // geometry while its working projection is updated.
        polygons.forEach(function(item) {
            if (!item || !item.geometry) return;
            ensureAreaFields(item);
            item.sourceProjection = item.sourceProjection || "EPSG:4326";

            // Perform a real coordinate transformation and retain the
            // projected geometry.  The Google Maps display geometry remains
            // WGS84 lon/lat because the map API requires geographic coords.
            item.projectedGeometry = geometryForProjection(item.geometry, targetProjection);
            item.workingProjection = targetProjection;
            item.areaAfterHa = areaAfterHaForGeometry(item.geometry, targetProjection);
        });

        exportProjection = targetProjection;
        reprojectProjection = targetProjection;

        const select = document.getElementById("reprojectProjectionSelect");
        if (select) select.value = targetProjection;

        const coordinateSystemElement = document.getElementById("coordinateSystem");
        if (coordinateSystemElement) {
            coordinateSystemElement.innerHTML =
                "<b>Working Coordinate System:</b> " + info.label + " (" + info.epsg + ")" +
                "<br><small>Map display and saved KML coordinates remain WGS 84 longitude/latitude; calculations use the selected working projection.</small>";
        }

        recalculateAllAreaAfter();
        renderPolygons();
        createPolygonList();
        updateToolbar();
        setStatus("KML reprojected to " + info.label + ". The dataset is ready for other GIS operations.");
    } catch (error) {
        console.error(error);
        alert("KML reprojection error:\n" + error.message);
    }
}

/* =========================================================
   LOAD KML
========================================================= */

function loadKML(text, options) {

    options = options || {};
    let targetProjection = options.reprojectTo || "EPSG:4326";

    if (!exportProjectionDefinitions[targetProjection]) {
        throw new Error("Unsupported target projection: " + targetProjection);
    }

    if (targetProjection !== "EPSG:4326") {
        registerProjectionDefinition(targetProjection);
    }

    clearEverything(false);
    exportProjection = targetProjection;
    reprojectProjection = targetProjection === "EPSG:4326" ? reprojectProjection : targetProjection;

    const coordinateSystemElement = document.getElementById("coordinateSystem");
    if (coordinateSystemElement) {
        const info = exportProjectionDefinitions[targetProjection];
        coordinateSystemElement.innerHTML =
            "<b>Working Coordinate System:</b> " + info.label + " (" + info.epsg + ")" +
            "<br><small>Map display and saved KML coordinates remain WGS 84 longitude/latitude; calculations use the selected working projection.</small>";
    }

    const parser = new DOMParser();
    const xml = parser.parseFromString(text, "application/xml");
    const parserError = xml.querySelector("parsererror");

    if (parserError) throw new Error("Invalid KML XML.");

    // KML itself is normally WGS 84, but this application also writes the
    // selected UTM EPSG in Document/ExtendedData.  When reopening one of
    // those saved files, detect that metadata and inverse-transform the
    // coordinates back to WGS 84 before giving them to Google Maps.
    let metadataProjection = "EPSG:4326";
    let coordinatesProjection = "EPSG:4326";
    const documentElement = xml.getElementsByTagName("Document")[0];
    if (documentElement) {
        const dataElements = Array.from(documentElement.getElementsByTagName("Data"));
        const epsgData = dataElements.find(function(data) {
            return String(data.getAttribute("name") || "").toLowerCase() === "epsg";
        });
        if (epsgData) {
            const valueElement = epsgData.getElementsByTagName("value")[0];
            const value = valueElement ? valueElement.textContent.trim() : "";
            if (exportProjectionDefinitions[value]) metadataProjection = value;
        }

        /* New files written by this editor keep KML coordinates in WGS 84
           because KML 2.2 has no generic UTM coordinate reference system.
           Older versions wrote UTM coordinates directly; those files are
           detected per-feature below by their coordinate ranges. */
        const coordProjectionData = dataElements.find(function(data) {
            return String(data.getAttribute("name") || "").toLowerCase() === "coordinateprojection";
        });
        if (coordProjectionData) {
            const valueElement = coordProjectionData.getElementsByTagName("value")[0];
            const value = valueElement ? valueElement.textContent.trim() : "";
            if (exportProjectionDefinitions[value]) coordinatesProjection = value;
        }
    }

    if (!options.reprojectTo && metadataProjection !== "EPSG:4326") {
        targetProjection = metadataProjection;
        registerProjectionDefinition(metadataProjection);
        exportProjection = metadataProjection;
        reprojectProjection = metadataProjection;
    }

    const placemarks = Array.from(xml.getElementsByTagName("Placemark"));
    let counter = 1;

    function addLoadedFeature(idPrefix, baseName, geometry, attributes) {
        if (!geometry) return;

        function hasNonGeographicCoordinates(g) {
            let found = false;
            function walk(value) {
                if (found) return;
                if (Array.isArray(value) && value.length >= 2 &&
                    typeof value[0] === "number" && typeof value[1] === "number") {
                    if (Math.abs(value[0]) > 180 || Math.abs(value[1]) > 90) found = true;
                    return;
                }
                if (Array.isArray(value)) value.forEach(walk);
            }
            if (g && g.coordinates) walk(g.coordinates);
            return found;
        }

        /* Prefer the explicit coordinateProjection marker. For legacy files
           that only contain an EPSG metadata field, only treat coordinates
           as UTM when their numeric range proves they cannot be lon/lat. */
        const legacyProjected = metadataProjection !== "EPSG:4326" && hasNonGeographicCoordinates(geometry);
        const featureSourceProjection = coordinatesProjection !== "EPSG:4326"
            ? coordinatesProjection
            : (legacyProjected ? metadataProjection : "EPSG:4326");

        const sourceGeometry = featureSourceProjection === "EPSG:4326"
            ? geometry
            : geometryForDisplay(geometry, featureSourceProjection);

        const originalArea = areaBeforeHaForGeometry(sourceGeometry);
        const projectedArea = areaAfterHaForGeometry(sourceGeometry, targetProjection);
        const displayGeometry = sourceGeometry;

        const item = {
            id: idPrefix + "_" + counter,
            name: baseName,
            attributes: attributes || {},
            geometry: displayGeometry,
            areaBeforeHa: Number(originalArea),
            areaAfterHa: Number(projectedArea),
            sourceProjection: featureSourceProjection,
            workingProjection: targetProjection,
            projectedGeometry: targetProjection === "EPSG:4326"
                ? JSON.parse(JSON.stringify(displayGeometry))
                : geometryForProjection(displayGeometry, targetProjection)
        };

        polygons.push(item);
        counter++;
    }

    placemarks.forEach(function(placemark) {
        const nameElement = placemark.getElementsByTagName("name")[0];
        const baseName = nameElement ? nameElement.textContent.trim() : "Feature " + counter;
        const attributes = {};

        // Preserve useful KML Placemark metadata for the feature information popup.
        Array.from(placemark.getElementsByTagName("Data")).forEach(function(node) {
            const key = node.getAttribute("name");
            const valueNode = node.getElementsByTagName("value")[0];
            if (key) attributes[key] = valueNode ? valueNode.textContent.trim() : "";
        });
        Array.from(placemark.getElementsByTagName("SimpleData")).forEach(function(node) {
            const key = node.getAttribute("name");
            if (key) attributes[key] = node.textContent.trim();
        });
        const descriptionNode = placemark.getElementsByTagName("description")[0];
        if (descriptionNode && descriptionNode.textContent.trim()) {
            attributes.Description = descriptionNode.textContent.trim();
        }
        const idAttribute = placemark.getAttribute("id");
        if (idAttribute && !attributes.KML_ID) attributes.KML_ID = idAttribute;

        Array.from(placemark.getElementsByTagName("Polygon")).forEach(function(polyElement) {
            const feature = parsePolygon(polyElement);
            if (feature) addLoadedFeature("Polygon", baseName, feature.geometry, attributes);
        });

        Array.from(placemark.getElementsByTagName("LineString")).forEach(function(lineElement) {
            const coordinates = getCoordinates(lineElement);
            if (coordinates.length >= 2) {
                addLoadedFeature("Polyline", baseName, turf.lineString(coordinates).geometry, attributes);
            }
        });

        Array.from(placemark.getElementsByTagName("Point")).forEach(function(pointElement) {
            const coordinates = getCoordinates(pointElement);
            if (coordinates.length >= 1) {
                addLoadedFeature("Point", baseName, turf.point(coordinates[0]).geometry, attributes);
            }
        });
    });

    if (polygons.length === 0) {
        alert("No Polygon, Polyline or Point geometry found.");
        return;
    }

    editedFeatureObjects = new WeakSet();
    recalculateAllAreaAfter();
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomAll();

    const info = exportProjectionDefinitions[targetProjection];
    const actionText = coordinatesProjection !== "EPSG:4326"
        ? "Projected KML detected (" + coordinatesProjection + ") and displayed correctly in WGS 84."
        : (targetProjection === "EPSG:4326"
            ? "KML loaded in WGS 84."
            : "KML uploaded and prepared for " + info.label + ".");

    updateReprojectControls(true);
    setStatus(actionText + " Area Before and Area After calculated for " + polygons.length + " feature(s). Select a projection and click Reproject KML when needed.");
}

/* =========================================================
   PARSE POLYGON
========================================================= */

function parsePolygon(
    element
) {

    const outer =
        element.getElementsByTagName(
            "outerBoundaryIs"
        )[0];


    if (!outer)
        return null;


    const outerRing =
        outer.getElementsByTagName(
            "LinearRing"
        )[0];


    if (!outerRing)
        return null;


    const outerCoordinates =
        getCoordinates(
            outerRing
        );


    if (
        outerCoordinates.length < 4
    ) {

        return null;
    }


    const rings = [

        outerCoordinates

    ];


    const innerBoundaries =
        Array.from(
            element.getElementsByTagName(
                "innerBoundaryIs"
            )
        );


    innerBoundaries.forEach(
        function(boundary) {


            const ring =
                boundary.getElementsByTagName(
                    "LinearRing"
                )[0];


            if (!ring)
                return;


            const coords =
                getCoordinates(
                    ring
                );


            if (
                coords.length >= 4
            ) {

                rings.push(
                    coords
                );

            }

        }
    );


    return turf.polygon(
        rings
    );
}


/* =========================================================
   READ KML COORDINATES
========================================================= */

function getCoordinates(
    ring
) {

    const element =
        ring.getElementsByTagName(
            "coordinates"
        )[0];


    if (!element)
        return [];


    const text =
        element.textContent.trim();


    if (!text)
        return [];


    const coordinates = [];


    text.split(/\s+/)
        .forEach(
            function(value) {


                const parts =
                    value.split(",");


                if (
                    parts.length >= 2
                ) {


                    const lng =
                        parseFloat(
                            parts[0]
                        );


                    const lat =
                        parseFloat(
                            parts[1]
                        );


                    if (
                        Number.isFinite(
                            lng
                        ) &&
                        Number.isFinite(
                            lat
                        )
                    ) {

                        coordinates.push([
                            lng,
                            lat
                        ]);

                    }

                }

            }
        );


    return coordinates;
}


/* =========================================================
   RENDER POLYGONS
========================================================= */

function renderPolygons() {

    recalculateAllAreaAfter();

    renderedPolygons.forEach(
        function(poly) {

            poly.setMap(null);

        }
    );


    renderedPolygons = [];


    polygons.forEach(
        function(item,index) {

            renderPolygon(
                item,
                index
            );

        }
    );
}


function featureInfoEscape(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function showFeatureInfo(index, position) {
    const item = polygons[index];
    if (!item) return;

    if (!featureInfoWindow) {
        featureInfoWindow = new google.maps.InfoWindow({ maxWidth: 360 });
    }

    const rows = [
        ["Name", item.name || "—"],
        ["Feature ID", item.id || "—"],
        ["Geometry type", item.geometry && item.geometry.type || "—"],
        ["Area before (ha)", Number.isFinite(Number(item.areaBeforeHa)) ? Number(item.areaBeforeHa).toFixed(4) : "—"],
        ["Area after (ha)", Number.isFinite(Number(item.areaAfterHa)) ? Number(item.areaAfterHa).toFixed(4) : "—"],
        ["Source projection", item.sourceProjection || "—"],
        ["Working projection", item.workingProjection || "—"],
        ["Editing status", editedFeatureObjects.has(item) ? "Edited" : "Not edited"]
    ];
    const attrs = item.attributes || {};
    Object.keys(attrs).forEach(function(key) {
        rows.push([key, attrs[key]]);
    });

    let html = '<div style="font:13px/1.45 Arial,sans-serif;min-width:230px;max-width:330px;color:#202124;">';
    html += '<div style="font-size:15px;font-weight:700;padding:2px 28px 8px 0;border-bottom:1px solid #ddd;margin-bottom:6px;">' + featureInfoEscape(item.name || item.id || "Feature information") + '</div>';
    html += '<div style="max-height:300px;overflow:auto;"><table style="border-collapse:collapse;width:100%;table-layout:fixed;">';
    rows.forEach(function(row) {
        html += '<tr><th style="text-align:left;vertical-align:top;padding:5px 7px 5px 0;border-bottom:1px solid #eee;width:42%;overflow-wrap:anywhere;">' + featureInfoEscape(row[0]) + '</th>';
        html += '<td style="vertical-align:top;padding:5px 0;border-bottom:1px solid #eee;overflow-wrap:anywhere;white-space:pre-wrap;">' + featureInfoEscape(row[1]) + '</td></tr>';
    });
    html += '</table></div></div>';

    featureInfoWindow.setContent(html);
    featureInfoWindow.setPosition(position || map.getCenter());
    featureInfoWindow.open({ map: map, shouldFocus: false });
}

/* =========================================================
   RENDER SINGLE POLYGON

   IMPORTANT:
   FILL = 0
========================================================= */

function renderPolygon(item, index) {

    if (!item || !item.geometry) return;

    const geometry = item.geometry;
    const isSelected = index === selectedIndex;
    const isMergeSelected =
        currentMode === "merge" &&
        mergeSelectedIndices.indexOf(index) !== -1;

    const strokeColor = isMergeSelected
        ? "#00ff00"
        : isSelected
            ? "#ff0000"
            : "#00ffff";

    const strokeWeight = isMergeSelected
        ? 5
        : isSelected
            ? 4
            : 2;

    const clickable = currentMode === "select" || currentMode === "merge";

    function handleClick(event) {
        if (currentMode === "select") {
            selectPolygon(index);
        } else if (currentMode === "merge" && geometry.type !== "Point" && geometry.type !== "LineString") {
            const multiSelect = event && event.domEvent &&
                (event.domEvent.ctrlKey || event.domEvent.metaKey);

            if (!multiSelect && mergeSelectedIndices.length > 0) {
                mergeSelectedIndices = [];
            }
            toggleMergeSelection(index);
        }
    }

    if (geometry.type === "Polygon" || geometry.type === "MultiPolygon") {
        const paths = [];

        if (geometry.type === "Polygon") {
            geometry.coordinates.forEach(function(ring) {
                paths.push(ring.map(function(c) {
                    return { lat: c[1], lng: c[0] };
                }));
            });
        } else {
            geometry.coordinates.forEach(function(poly) {
                poly.forEach(function(ring) {
                    paths.push(ring.map(function(c) {
                        return { lat: c[1], lng: c[0] };
                    }));
                });
            });
        }

        const object = new google.maps.Polygon({
            paths: paths,
            strokeColor: strokeColor,
            strokeOpacity: 1,
            strokeWeight: strokeWeight,
            fillOpacity: currentMode === "merge" ? 0.12 : 0,
            clickable: clickable,
            zIndex: isSelected ? 20 : 10
        });

        object.setMap(map);
        object.addListener("click", handleClick);
        object.addListener("dblclick", function(event) {
            if (event && event.domEvent && event.domEvent.preventDefault) event.domEvent.preventDefault();
            showFeatureInfo(index, event && event.latLng);
        });
        renderedPolygons.push(object);
        return;
    }

    if (geometry.type === "LineString") {
        const path = geometry.coordinates.map(function(c) {
            return { lat: c[1], lng: c[0] };
        });

        const object = new google.maps.Polyline({
            path: path,
            strokeColor: strokeColor,
            strokeOpacity: 1,
            /* Slightly wider hit area keeps polyline selection reliable
               without changing the stored geometry. */
            strokeWeight: isSelected ? 5 : 4,
            clickable: true,
            zIndex: isSelected ? 25 : 12
        });

        object.setMap(map);
        object.addListener("click", handleClick);
        object.addListener("dblclick", function(event) {
            if (event && event.domEvent && event.domEvent.preventDefault) event.domEvent.preventDefault();
            showFeatureInfo(index, event && event.latLng);
        });
        renderedPolygons.push(object);
        return;
    }

    if (geometry.type === "Point") {
        const c = geometry.coordinates;
        const object = new google.maps.Marker({
            position: { lat: c[1], lng: c[0] },
            map: map,
            title: item.name || item.id || "Point",
            clickable: true,
            zIndex: isSelected ? 30 : 15
        });

        object.addListener("click", handleClick);
        object.addListener("dblclick", function(event) {
            if (event && event.domEvent && event.domEvent.preventDefault) event.domEvent.preventDefault();
            showFeatureInfo(index, event && event.latLng || object.getPosition());
        });
        renderedPolygons.push(object);
    }
}

/* =========================================================
   POLYGON LIST
========================================================= */

function createPolygonList() {
    const list = document.getElementById("polygonList");
    if (!list) return;

    // Keep the selected-feature area summary, then list every feature in status groups.
    let summary = '<div class="area-table-wrap"><table class="area-table"><thead><tr>' +
        '<th>Selected Feature</th><th>Type</th><th>Area Before<br>(ha)</th><th>Area After<br>(ha)</th>' +
        '</tr></thead><tbody>';
    if (selectedIndex >= 0 && polygons[selectedIndex]) {
        const item = polygons[selectedIndex];
        ensureAreaFields(item);
        const typeLabel = item.geometry && item.geometry.type ? item.geometry.type : "Feature";
        const before = Number(item.areaBeforeHa || 0).toFixed(6);
        const after = Number(item.areaAfterHa || 0).toFixed(6);
        const featureName = item.name || item.id || ("Feature_" + (selectedIndex + 1));
        summary += '<tr class="feature-link selected" data-feature-index="' + selectedIndex + '">' +
            '<td><b>' + escapeXML(featureName) + '</b></td><td>' + escapeXML(typeLabel) + '</td>' +
            '<td class="area-number">' + before + '</td><td class="area-number">' + after + '</td></tr>';
    } else {
        summary += '<tr><td colspan="4">Select a feature to view its area.</td></tr>';
    }
    summary += '</tbody></table></div>';

    const edited = [];
    const notEdited = [];
    polygons.forEach((item, index) => {
        (editedFeatureObjects.has(item) ? edited : notEdited).push({ item, index });
    });

    function makeRows(rows, state) {
        if (!rows.length) return '<div class="feature-empty">No ' + state.toLowerCase() + ' polygons.</div>';
        return rows.map(({ item, index }) => {
            const name = item.name || item.id || ("Polygon " + (index + 1));
            const selected = index === selectedIndex ? ' selected' : '';
            return '<button type="button" class="polygon-item' + selected + '" data-feature-index="' + index +
                '" onclick="selectPolygon(' + index + ')" title="Select and zoom to ' + escapeXML(name) + '">' +
                '<span class="polygon-item-name">' + escapeXML(name) + '</span>' +
                '<span class="polygon-item-type">' + escapeXML(item.geometry && item.geometry.type || 'Feature') + '</span>' +
                '</button>';
        }).join('');
    }

    list.innerHTML = summary +
        '<section class="feature-category not-edited-category">' +
        '<div class="feature-category-heading"><b>Not edited</b><span>' + notEdited.length + '</span></div>' +
        '<div class="feature-category-items">' + makeRows(notEdited, 'Not edited') + '</div></section>' +
        '<section class="feature-category edited-category">' +
        '<div class="feature-category-heading"><b>Edited</b><span>' + edited.length + '</span></div>' +
        '<div class="feature-category-items">' + makeRows(edited, 'Edited') + '</div></section>';
}

/* =========================================================
   SELECT POLYGON
========================================================= */

function deselectPolygon() {

    selectedIndex =
        -1;

    if (typeof mergeSelectedIndices !== "undefined") {
        mergeSelectedIndices = [];
    }

    renderPolygons();

    createPolygonList();

    updateToolbar();

    setStatus(
        "Polygon deselected."
    );
}


/* =========================================================
   SELECT POLYGON
========================================================= */

function selectPolygon(
    index
) {

    if (
        currentMode !==
        "select"
    ) {

        alert(
            "Finish or cancel the current operation first."
        );

        return;
    }


    selectedIndex =
        index;


    renderPolygons();

    createPolygonList();

    zoomSelected();

    updateToolbar();


    setStatus(

        "Selected: " +

        polygons[index].name +

        ". Choose Edit, Add Vertex, Delete Vertex or Delete."

    );
}


/* =========================================================
   SELECT TOOL
========================================================= */

function activateSelect() {

    if (
        currentMode !==
        "select"
    ) {

        cancelOperation();

    }


    currentMode =
        "select";


    clearOperationGraphics();


    setActiveTool(
        "selectTool"
    );


    renderPolygons();

    updateToolbar();


    setStatus(
        "Select a feature."
    );
}


/* =========================================================
   DRAW NEW POLYGON
========================================================= */

function activateDraw() {


    if (
        currentMode !==
        "select"
    ) {

        cancelOperation();

    }


    currentMode =
        "draw";


    selectedIndex =
        -1;


    operationPoints =
        [];


    prepareMapForOperation();


    setActiveTool(
        "drawTool"
    );


    showDrawingMessage(
        "Draw mode: click map to add vertices. Drag vertices if required. Click ✓ Finish."
    );


    startMapClickListener();


    updateToolbar();


    setStatus(
        "Draw mode active. Click on the map to create a new polygon."
    );
}


/* =========================================================
   CLIP SELECTED POLYGON
========================================================= */

function activateClip() {


    if (
        selectedIndex < 0
    ) {

        alert(
            "Please select a polygon first."
        );

        return;
    }

    const clipType = polygons[selectedIndex] && polygons[selectedIndex].geometry
        ? polygons[selectedIndex].geometry.type
        : "";

    if (clipType !== "Polygon" && clipType !== "MultiPolygon") {
        alert("Clip is available for polygon geometry only.");
        return;
    }


    currentMode =
        "clip";


    operationPoints =
        [];


    prepareMapForOperation();


    setActiveTool(
        "clipTool"
    );


    showDrawingMessage(
        "Clip mode: draw the area to remove. Vertices are shown. Click ✓ Finish."
    );


    startMapClickListener();


    updateToolbar();


    setStatus(
        "Clip mode active. Draw the area to remove from the selected polygon."
    );
}


/* =========================================================
   SPLIT SELECTED POLYGON

   Draw a multi-point cutting line using two or more clicks.
   All clicked points define the cutting line.
========================================================= */
function activateSplit() {

    if (selectedIndex < 0) {

        alert(
            "Please select a polygon first."
        );

        return;
    }


    if (
        !polygons[selectedIndex] ||
        polygons[selectedIndex].geometry.type !== "Polygon" &&
        polygons[selectedIndex].geometry.type !== "MultiPolygon"
    ) {

        alert(
            "Split currently works with Polygon or MultiPolygon geometry."
        );

        return;
    }


    if (currentMode !== "select") {

        cancelOperation();

    }


    currentMode =
        "split";

    operationPoints =
        [];

    prepareMapForOperation();

    setActiveTool(
        "splitTool"
    );

    showDrawingMessage(
        "Split mode: click points to draw the complete cutting line across the parcel, then click ✓ Finish."
    );

    startMapClickListener();

    updateToolbar();

    setStatus(
        "Split mode active. Draw a line that crosses the selected parcel."
    );
}


/* =========================================================
   MERGE SELECTED POLYGONS
========================================================= */

function activateMerge() {

    if (polygons.length < 2) {

        alert(
            "At least two polygons are required to merge."
        );

        return;
    }


    if (currentMode !== "select") {

        cancelOperation();

    }


    currentMode =
        "merge";


    mergeSelectedIndices =
        [];


    selectedIndex =
        -1;


    clearOperationGraphics();


    if (mapClickListener) {

        google.maps.event.removeListener(
            mapClickListener
        );

        mapClickListener =
            null;
    }


    map.setOptions({

        draggableCursor:
            "pointer",

        disableDoubleClickZoom:
            true

    });


    setActiveTool(
        "mergeTool"
    );


    showDrawingMessage(
        "Merge mode: click two or more polygons to select them, then click ✓ Finish."
    );


    renderPolygons();

    createPolygonList();

    updateToolbar();


    setStatus(
        "Merge mode active. Select two or more polygons."
    );
}


/* =========================================================
   TOGGLE MERGE SELECTION
========================================================= */

function toggleMergeSelection(index) {

    if (
        currentMode !==
        "merge"
    ) {

        return;
    }


    const position =
        mergeSelectedIndices.indexOf(
            index
        );


    if (
        position === -1
    ) {

        mergeSelectedIndices.push(
            index
        );

    }

    else {

        mergeSelectedIndices.splice(
            position,
            1
        );

    }


    renderPolygons();


    const count =
        mergeSelectedIndices.length;


    if (count < 2) {

        setStatus(
            count +
            " polygon selected. Select at least 2 polygons to merge."
        );

    }

    else {

        setStatus(
            count +
            " polygons selected. Click ✓ Finish to merge them."
        );

    }


    updateToolbar();
}


/* =========================================================
   FINISH MERGE
========================================================= */

function finishMerge() {

    if (
        mergeSelectedIndices.length <
        2
    ) {

        alert(
            "Please select at least two polygons to merge."
        );

        return;
    }


    const selected =
        mergeSelectedIndices
            .slice()
            .sort(function(a,b) {
                return a - b;
            });


    const sourceItems =
        selected.map(function(index) {

            return polygons[index];

        });


    /* =========================================
       Merge only compatible polygon geometries.
       Turf 7 union accepts a FeatureCollection
       of Polygon / MultiPolygon features.
    ========================================= */

    const features = [];


    for (
        let i = 0;
        i < sourceItems.length;
        i++
    ) {

        const item =
            sourceItems[i];


        if (
            !item ||
            !item.geometry ||
            (
                item.geometry.type !== "Polygon" &&
                item.geometry.type !== "MultiPolygon"
            )
        ) {

            alert(
                "Merge currently supports Polygon and MultiPolygon geometries only."
            );

            return;
        }


        try {

            features.push(
                turf.feature(
                    item.geometry
                )
            );

        }

        catch (error) {

            console.error(
                "Merge feature creation error:",
                error
            );

            alert(
                "One of the selected polygons has invalid geometry and could not be merged."
            );

            return;
        }

    }


    let mergedFeature = null;


    try {

        mergedFeature =
            turf.union(
                turf.featureCollection(
                    features
                )
            );

    }

    catch (error) {

        console.error(
            "Polygon merge error:",
            error
        );

        alert(
            "The selected polygons could not be merged.\n\n" +
            error.message
        );

        return;
    }


    if (
        !mergedFeature ||
        !mergedFeature.geometry
    ) {

        alert(
            "The merge did not produce a valid polygon geometry."
        );

        return;
    }


    if (
        mergedFeature.geometry.type !== "Polygon" &&
        mergedFeature.geometry.type !== "MultiPolygon"
    ) {

        alert(
            "The merge result is not a Polygon or MultiPolygon."
        );

        return;
    }


    if (
        typeof turf.booleanValid ===
        "function"
    ) {

        try {

            if (
                !turf.booleanValid(
                    mergedFeature
                )
            ) {

                alert(
                    "The merge produced invalid polygon geometry."
                );

                return;
            }

        }

        catch (error) {

            console.warn(
                "Merge validity check could not be completed:",
                error
            );

        }

    }


    /* =========================================
       Preserve the first selected feature's
       identity/name, then replace all selected
       source features with the merged geometry.
    ========================================= */

    const firstIndex =
        selected[0];


    const firstItem =
        polygons[firstIndex];


    const mergedItem = {

        id:
            firstItem.id ||
            (
                "Polygon_" +
                (firstIndex + 1)
            ),

        name:
            firstItem.name ||
            (
                "Merged Polygon " +
                (firstIndex + 1)
            ),

        geometry:
            mergedFeature.geometry,

        areaBeforeHa:
            sourceItems.reduce(function(sum, sourceItem) {
                return sum + Number(sourceItem && sourceItem.areaBeforeHa || 0);
            }, 0),

        areaAfterHa:
            areaAfterHaForGeometry(mergedFeature.geometry),

        sourceProjection:
            "EPSG:4326",

        workingProjection:
            exportProjection,

        projectedGeometry:
            geometryForProjection(mergedFeature.geometry, exportProjection)

    };


    saveHistory();


    for (
        let i = selected.length - 1;
        i >= 0;
        i--
    ) {

        polygons.splice(
            selected[i],
            1
        );

    }


    polygons.splice(
        firstIndex,
        0,
        mergedItem
    );

    // A successful merge is a committed geometry modification.
    markFeatureEdited(mergedItem);

    selectedIndex =
        firstIndex;


    mergeSelectedIndices =
        [];


    stopCurrentOperation();


    createPolygonList();

    updateToolbar();


    setStatus(
        "✓ " +
        sourceItems.length +
        " polygons merged successfully."
    );
}


/* =========================================================
   PREPARE MAP
========================================================= */

function prepareMapForOperation() {


    renderedPolygons.forEach(
        function(poly) {

            poly.setOptions({

                clickable:
                    false

            });

        }
    );


    map.setOptions({

        draggableCursor:
            "crosshair",

        disableDoubleClickZoom:
            true

    });
}


/* =========================================================
   MAP CLICK LISTENER
========================================================= */

function startMapClickListener() {

    if (mapClickListener) {
        google.maps.event.removeListener(mapClickListener);
    }

    mapClickListener = map.addListener("click", function(event) {

        if (currentMode === "addVertex") {
            addVertexAtLocation(event.latLng);
            return;
        }

        const snappedLatLng = snapLatLng(event.latLng);

        if (currentMode === "drawPoint" && operationPoints.length >= 1) {
            operationPoints[0] = {
                lat: snappedLatLng.lat(),
                lng: snappedLatLng.lng()
            };
        } else {
            operationPoints.push({
                lat: snappedLatLng.lat(),
                lng: snappedLatLng.lng()
            });
        }

        updateOperationGraphics();

        setStatus(
            "Vertices: " + operationPoints.length +
            ". Continue drawing or click ✓ Finish."
        );
    });
}

/* =========================================================
   DRAW OPERATION GRAPHICS
========================================================= */

function updateOperationGraphics() {


    clearOperationGraphics();


    const path =
        operationPoints.map(
            function(p) {

                return {

                    lat:
                        p.lat,

                    lng:
                        p.lng

                };

            }
        );


    /* =============================================
       LINE
    ============================================= */

    if (
        path.length >= 1
    ) {


        operationPolyline =
            new google.maps.Polyline({

                path:
                    path,

                strokeColor:
                    "#ff0000",

                strokeOpacity:
                    1,

                strokeWeight:
                    3,

                clickable:
                    false,

                zIndex:
                    100

            });


        operationPolyline.setMap(
            map
        );

    }


    /* =============================================
       PREVIEW POLYGON
    ============================================= */

    if (
        currentMode !== "split" &&
        path.length >= 3
    ) {


        operationPreviewPolygon =
            new google.maps.Polygon({

                paths:
                    path,

                strokeColor:
                    "#ff0000",

                strokeOpacity:
                    1,

                strokeWeight:
                    2,

                fillOpacity:
                    0,

                clickable:
                    false,

                zIndex:
                    99

            });


        operationPreviewPolygon
            .setMap(map);

    }


    /* =============================================
       VISIBLE VERTICES
    ============================================= */

    operationPoints.forEach(
        function(point,index) {


            const vertex =
                new google.maps.Circle({

                    map:
                        map,

                    center: {

                        lat:
                            point.lat,

                        lng:
                            point.lng

                    },

                    radius:
                        getVertexRadius(),

                    strokeColor:
                        "#ffffff",

                    strokeOpacity:
                        1,

                    strokeWeight:
                        2,

                    fillColor:
                        "#ff0000",

                    fillOpacity:
                        1,

                    draggable:
                        true,

                    clickable:
                        true,

                    zIndex:
                        200

                });


            vertex.addListener(
                "drag",
                function(event) {


                    const snappedLatLng = snapLatLng(event.latLng, {
                        excludeOperationIndex: index
                    });

                    operationPoints[index] = {

                        lat:
                            snappedLatLng.lat(),

                        lng:
                            snappedLatLng.lng()

                    };


                    updateOperationLineOnly();

                }
            );


            vertex.addListener(
                "dragend",
                function() {

                    updateOperationGraphics();

                }
            );


            operationVertices.push(
                vertex
            );

        }
    );
}


/* =========================================================
   UPDATE ONLY LINE DURING VERTEX DRAG
========================================================= */

function updateOperationLineOnly() {


    if (
        !operationPolyline
    )
        return;


    operationPolyline.setPath(

        operationPoints.map(
            function(p) {

                return {

                    lat:
                        p.lat,

                    lng:
                        p.lng

                };

            }
        )

    );


    if (
        operationPreviewPolygon
    ) {


        operationPreviewPolygon
            .setPath(

                operationPoints.map(
                    function(p) {

                        return {

                            lat:
                                p.lat,

                            lng:
                                p.lng

                        };

                    }
                )

            );

    }
}


/* =========================================================
   VERTEX RADIUS
========================================================= */

function getVertexRadius() {

    if (!map)
        return 3;

    const zoom =
        map.getZoom();


    if (zoom >= 18)
        return 1.5;

    if (zoom >= 15)
        return 2.0;

    if (zoom >= 12)
        return 2.5;

    return 3.5;
}


/* =========================================================
   UNDO
========================================================= */

function undoAction() {


    /* ==========================================
       DRAW / CLIP:
       Undo last vertex
    ========================================== */

    if (
        currentMode === "draw" ||
        currentMode === "clip" ||
        currentMode === "split"
    ) {


        if (
            operationPoints.length === 0
        )
            return;


        operationPoints.pop();


        updateOperationGraphics();


        setStatus(
            "Last vertex removed."
        );


        return;
    }


    /* ==========================================
       NORMAL EDIT HISTORY
    ========================================== */

    if (
        undoStack.length === 0
    ) {

        return;
    }


    const current =
        cloneData(
            polygons
        );


    redoStack.push(
        current
    );


    polygons =
        undoStack.pop();


    if (
        selectedIndex >=
        polygons.length
    ) {

        selectedIndex =
            polygons.length - 1;

    }


    renderPolygons();

    createPolygonList();

    updateToolbar();


    setStatus(
        "Undo completed."
    );
}


/* =========================================================
   REDO
========================================================= */

function redoAction() {


    if (
        currentMode === "draw" ||
        currentMode === "clip" ||
        currentMode === "split" ||
        currentMode === "merge"
    ) {

        return;

    }


    if (
        redoStack.length === 0
    ) {

        return;

    }


    undoStack.push(
        cloneData(
            polygons
        )
    );


    polygons =
        redoStack.pop();


    renderPolygons();

    createPolygonList();

    updateToolbar();


    setStatus(
        "Redo completed."
    );
}


/* =========================================================
   DELETE SELECTED
========================================================= */

function deleteSelected(event) {

    /* Prevent the browser/button event from doing anything else. */
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    /* DELETE must work only when a valid parcel is selected. */
    if (!Number.isInteger(selectedIndex) ||
        selectedIndex < 0 ||
        selectedIndex >= polygons.length) {

        alert("Please select a polygon first.");
        updateToolbar();
        return false;
    }

    /* Keep the currently selected parcel index before changing state. */
    const deleteIndex = selectedIndex;
    const deleteName =
        polygons[deleteIndex] && polygons[deleteIndex].name
            ? polygons[deleteIndex].name
            : "selected polygon";

    const answer = confirm(
        "Delete \"" + deleteName + "\"?\n\nThis action can be undone with Undo."
    );

    if (!answer) {
        return false;
    }

    /* Save the complete parcel array BEFORE deleting anything. */
    undoStack.push(cloneData(polygons));
    redoStack = [];

    /* Remove exactly the selected parcel. */
    polygons.splice(deleteIndex, 1);

    /* Remove all map graphics immediately. */
    renderedPolygons.forEach(function(poly) {
        poly.setMap(null);
    });
    renderedPolygons = [];

    /* Make Select mode the normal state after deletion. */
    currentMode = "select";
    operationPoints = [];
    clearOperationGraphics();
    clearEditVertices();

    if (mapClickListener) {
        google.maps.event.removeListener(mapClickListener);
        mapClickListener = null;
    }

    /* Select another remaining parcel, or clear selection. */
    if (polygons.length === 0) {
        selectedIndex = -1;
    } else if (deleteIndex < polygons.length) {
        selectedIndex = deleteIndex;
    } else {
        selectedIndex = polygons.length - 1;
    }

    /* Redraw everything from the updated polygons array. */
    renderPolygons();
    createPolygonList();
    setActiveTool("selectTool");
    hideDrawingMessage();
    updateToolbar();

    if (selectedIndex >= 0) {
        zoomSelected();
        setStatus(
            "✓ Deleted: " + deleteName + ". Next polygon selected."
        );
    } else {
        setStatus(
            "✓ Deleted: " + deleteName + ". No polygons remain."
        );
    }

    return false;
}


/* =========================================================
   EDIT MODE
========================================================= */

function activateEdit() {

    if (selectedIndex < 0 || !polygons[selectedIndex]) {
        alert("Please select a feature first.");
        return;
    }

    const geometry = polygons[selectedIndex].geometry;

    if (!geometry ||
        ["Polygon", "MultiPolygon", "LineString", "Point"].indexOf(geometry.type) === -1) {
        alert("This feature type cannot be edited.");
        return;
    }

    if (currentMode !== "select") cancelOperation();

    currentMode = "edit";
    vertexEditMode = "drag";
    editOriginalGeometry = cloneData(geometry);

    prepareMapForOperation();
    createEditVertices();

    setActiveTool("editTool");
    showDrawingMessage(
        geometry.type === "Point"
            ? "Edit mode: drag the point to move it. Click ✓ Finish to save."
            : "Edit mode: drag the visible vertices to modify the geometry. Click ✓ Finish to save."
    );

    updateToolbar();
    setStatus("Edit mode active. Drag vertices to modify the selected feature.");
}


/* =========================================================
   ADD VERTEX MODE
========================================================= */

function activateAddVertex() {

    if (selectedIndex < 0 || !polygons[selectedIndex]) {
        alert("Please select a polygon or polyline first.");
        return;
    }

    const type = polygons[selectedIndex].geometry.type;
    if (type !== "Polygon" && type !== "MultiPolygon" && type !== "LineString") {
        alert("Add Vertex is available for polygons and polylines only.");
        return;
    }

    if (currentMode !== "edit" && currentMode !== "addVertex") {
        activateEdit();
        if (currentMode !== "edit") return;
    }

    vertexEditMode = "drag";
    currentMode = "addVertex";
    createEditVertices();
    prepareMapForOperation();
    startMapClickListener();
    setActiveTool("addVertexTool");
    showDrawingMessage("Add Vertex: click near a polygon/line segment to insert a new vertex. Click ✓ Finish when complete.");
    updateToolbar();
    setStatus("Add Vertex mode active. Click on the selected geometry to add vertices.");
}


/* =========================================================
   DELETE VERTEX MODE
========================================================= */

function activateDeleteVertex() {

    if (selectedIndex < 0 || !polygons[selectedIndex]) {
        alert("Please select a polygon or polyline first.");
        return;
    }

    const type = polygons[selectedIndex].geometry.type;
    if (type !== "Polygon" && type !== "MultiPolygon" && type !== "LineString") {
        alert("Delete Vertex is available for polygons and polylines only.");
        return;
    }

    if (currentMode !== "edit" && currentMode !== "deleteVertex") {
        activateEdit();
        if (currentMode !== "edit") return;
    }

    vertexEditMode = "delete";
    currentMode = "deleteVertex";
    createEditVertices();
    prepareMapForOperation();
    setActiveTool("deleteVertexTool");
    showDrawingMessage("Delete Vertex: click a visible vertex to remove it. Polygon rings keep the minimum valid geometry.");
    updateToolbar();
    setStatus("Delete Vertex mode active. Click a vertex to remove it.");
}


/* =========================================================
   CREATE EDIT VERTICES
========================================================= */

function createEditVertices() {

    clearEditVertices();
    editVertexRefs = [];

    const geometry = polygons[selectedIndex].geometry;

    function addRingVertices(ring, polygonIndex, ringIndex) {
        if (!Array.isArray(ring)) return;
        const limit = ring.length > 1 ? ring.length - 1 : ring.length;

        for (let i = 0; i < limit; i++) {
            const ref = {
                kind: "ring",
                polygonIndex: polygonIndex,
                ringIndex: ringIndex,
                vertexIndex: i
            };
            editVertexRefs.push(ref);
            editVertices.push(createEditVertex(ring[i], ref));
        }
    }

    if (geometry.type === "Polygon") {
        geometry.coordinates.forEach(function(ring, ringIndex) {
            addRingVertices(ring, 0, ringIndex);
        });
    } else if (geometry.type === "MultiPolygon") {
        geometry.coordinates.forEach(function(poly, polygonIndex) {
            poly.forEach(function(ring, ringIndex) {
                addRingVertices(ring, polygonIndex, ringIndex);
            });
        });
    } else if (geometry.type === "LineString") {
        geometry.coordinates.forEach(function(coord, index) {
            const ref = { kind: "line", vertexIndex: index };
            editVertexRefs.push(ref);
            editVertices.push(createEditVertex(coord, ref));
        });
    } else if (geometry.type === "Point") {
        const ref = { kind: "point", vertexIndex: 0 };
        editVertexRefs.push(ref);
        editVertices.push(createEditVertex(geometry.coordinates, ref));
    }
}


/* =========================================================
   CREATE ONE EDIT VERTEX
========================================================= */

function createEditVertex(coord, ref) {

    const vertex = new google.maps.Circle({
        map: map,
        center: { lat: coord[1], lng: coord[0] },
        radius: getVertexRadius(),
        strokeColor: "#ffffff",
        strokeOpacity: 1,
        strokeWeight: 2,
        fillColor: vertexEditMode === "delete" ? "#c62828" : "#1976d2",
        fillOpacity: 1,
        draggable: vertexEditMode === "drag",
        clickable: true,
        zIndex: 300
    });

    vertex.addListener("click", function() {
        if (vertexEditMode === "delete") {
            deleteGeometryVertex(ref);
        }
    });

    vertex.addListener("drag", function(event) {
        if (vertexEditMode === "delete") return;
        updateGeometryVertex(ref, event.latLng.lng(), event.latLng.lat());
    });

    vertex.addListener("dragend", function() {
        renderEditedBoundary();
    });

    return vertex;
}


/* =========================================================
   UPDATE EDITED VERTEX
========================================================= */

function updateGeometryVertex(ref, lng, lat) {

    const geometry = polygons[selectedIndex].geometry;
    const inputLatLng = new google.maps.LatLng(lat, lng);
    const snappedLatLng = snapLatLng(inputLatLng, {
        excludeEditRef: ref
    });
    const coordinate = [snappedLatLng.lng(), snappedLatLng.lat()];

    if (ref.kind === "line") {
        geometry.coordinates[ref.vertexIndex] = coordinate;
    } else if (ref.kind === "point") {
        geometry.coordinates = coordinate;
    } else if (ref.kind === "ring") {
        const ring = geometry.type === "Polygon"
            ? geometry.coordinates[ref.ringIndex]
            : geometry.coordinates[ref.polygonIndex][ref.ringIndex];

        ring[ref.vertexIndex] = coordinate;

        if (ref.vertexIndex === 0 && ring.length > 1) {
            ring[ring.length - 1] = coordinate.slice();
        }
    }

    syncProjectedGeometry(polygons[selectedIndex]);
    recalculateAreaAfter(selectedIndex);
    renderEditedBoundary();
    createPolygonList();
}


function deleteGeometryVertex(ref) {

    const geometry = polygons[selectedIndex].geometry;

    if (ref.kind === "line") {
        if (geometry.coordinates.length <= 2) {
            alert("A polyline must contain at least 2 vertices.");
            return;
        }
        geometry.coordinates.splice(ref.vertexIndex, 1);
    } else if (ref.kind === "ring") {
        const ring = geometry.type === "Polygon"
            ? geometry.coordinates[ref.ringIndex]
            : geometry.coordinates[ref.polygonIndex][ref.ringIndex];

        const minimum = ref.ringIndex === 0 ? 4 : 4;
        if (ring.length <= minimum) {
            alert("A polygon ring must contain at least 3 unique vertices.");
            return;
        }

        const wasFirst = ref.vertexIndex === 0;
        ring.splice(ref.vertexIndex, 1);

        if (wasFirst) {
            ring[ring.length - 1] = ring[0].slice();
        }
    }

    syncProjectedGeometry(polygons[selectedIndex]);
    recalculateAreaAfter(selectedIndex);
    createEditVertices();
    renderEditedBoundary();
    createPolygonList();
    setStatus("Vertex deleted. Continue editing or click ✓ Finish.");
}


/* =========================================================
   ADD VERTEX AT NEAREST SEGMENT
========================================================= */

function addVertexAtLocation(latLng) {

    const geometry = polygons[selectedIndex].geometry;
    const snappedLatLng = snapLatLng(latLng);
    const point = [snappedLatLng.lng(), snappedLatLng.lat()];

    function nearestSegment(coords, closed) {
        let best = null;
        const count = closed ? coords.length - 1 : coords.length - 1;

        for (let i = 0; i < count; i++) {
            const a = coords[i];
            const b = coords[i + 1];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const len2 = dx * dx + dy * dy;
            let t = len2 > 0 ? ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / len2 : 0;
            t = Math.max(0, Math.min(1, t));
            const projected = [a[0] + t * dx, a[1] + t * dy];
            const ddx = point[0] - projected[0];
            const ddy = point[1] - projected[1];
            const d2 = ddx * ddx + ddy * ddy;
            if (!best || d2 < best.distance) {
                best = { distance: d2, index: i, point: projected };
            }
        }
        return best;
    }

    let best = null;

    if (geometry.type === "LineString") {
        best = nearestSegment(geometry.coordinates, false);
        if (best) geometry.coordinates.splice(best.index + 1, 0, best.point);
    } else if (geometry.type === "Polygon") {
        const ring = geometry.coordinates[0];
        best = nearestSegment(ring, true);
        if (best) ring.splice(best.index + 1, 0, best.point);
    } else if (geometry.type === "MultiPolygon") {
        geometry.coordinates.forEach(function(poly, polygonIndex) {
            poly.forEach(function(ring, ringIndex) {
                const candidate = nearestSegment(ring, true);
                if (candidate && (!best || candidate.distance < best.distance)) {
                    best = { ...candidate, polygonIndex, ringIndex };
                }
            });
        });
        if (best) {
            geometry.coordinates[best.polygonIndex][best.ringIndex]
                .splice(best.index + 1, 0, best.point);
        }
    }

    if (!best) return;

    syncProjectedGeometry(polygons[selectedIndex]);
    recalculateAreaAfter(selectedIndex);
    createEditVertices();
    renderEditedBoundary();
    createPolygonList();
    setStatus("Vertex added. Continue adding/editing or click ✓ Finish.");
}


/* =========================================================
   RENDER EDITED BOUNDARY
========================================================= */

function renderEditedBoundary() {

    if (selectedIndex < 0 || !polygons[selectedIndex]) return;

    if (operationPreviewPolygon) {
        operationPreviewPolygon.setMap(null);
        operationPreviewPolygon = null;
    }

    const geometry = polygons[selectedIndex].geometry;

    if (geometry.type === "Polygon" || geometry.type === "MultiPolygon") {
        const paths = [];
        if (geometry.type === "Polygon") {
            geometry.coordinates.forEach(function(ring) {
                paths.push(ring.map(function(c) { return { lat: c[1], lng: c[0] }; }));
            });
        } else {
            geometry.coordinates.forEach(function(poly) {
                poly.forEach(function(ring) {
                    paths.push(ring.map(function(c) { return { lat: c[1], lng: c[0] }; }));
                });
            });
        }

        operationPreviewPolygon = new google.maps.Polygon({
            paths: paths,
            strokeColor: "#ff9800",
            strokeOpacity: 1,
            strokeWeight: 4,
            fillOpacity: 0,
            clickable: false,
            zIndex: 250
        });
        operationPreviewPolygon.setMap(map);
    } else if (geometry.type === "LineString") {
        operationPreviewPolygon = new google.maps.Polyline({
            path: geometry.coordinates.map(function(c) { return { lat: c[1], lng: c[0] }; }),
            strokeColor: "#ff9800",
            strokeOpacity: 1,
            strokeWeight: 5,
            clickable: false,
            zIndex: 250
        });
        operationPreviewPolygon.setMap(map);
    } else if (geometry.type === "Point") {
        operationPreviewPolygon = new google.maps.Marker({
            position: { lat: geometry.coordinates[1], lng: geometry.coordinates[0] },
            map: map,
            clickable: false,
            zIndex: 250
        });
    }
}

/* =========================================================
   FINISH OPERATION
========================================================= */

function finishOperation() {


    /* =========================================
       DRAW POLYGON
    ========================================= */

    if (
        currentMode ===
        "draw"
    ) {

        finishDraw();

        return;
    }


    /* =========================================
       DRAW POLYLINE
    ========================================= */

    if (currentMode === "drawLine") {

        finishDrawLine();

        return;
    }


    /* =========================================
       DRAW POINT
    ========================================= */

    if (currentMode === "drawPoint") {

        finishDrawPoint();

        return;
    }


    /* =========================================
       CLIP
    ========================================= */

    if (
        currentMode ===
        "clip"
    ) {

        finishClip();

        return;
    }


    /* =========================================
       SPLIT
    ========================================= */

    if (
        currentMode ===
        "split"
    ) {

        finishSplit();

        return;
    }


    /* =========================================
       MERGE
    ========================================= */

    if (
        currentMode ===
        "merge"
    ) {

        finishMerge();

        return;
    }


    /* =========================================
       EDIT
    ========================================= */

    if (
        currentMode === "edit" ||
        currentMode === "addVertex" ||
        currentMode === "deleteVertex"
    ) {

        finishEdit();

        return;
    }
}


/* =========================================================
   FINISH DRAW
========================================================= */

function finishDraw() {


    if (
        operationPoints.length < 3
    ) {

        alert(
            "At least 3 vertices are required."
        );

        return;
    }


    const coordinates =
        operationPoints.map(
            function(p) {

                return [

                    p.lng,

                    p.lat

                ];

            }
        );


    coordinates.push(
        coordinates[0]
    );


    const feature =
        turf.polygon([
            coordinates
        ]);


    saveHistory();


    polygons.push({

        id:
            "Polygon_" +
            (polygons.length + 1),

        name:
            "New Polygon " +
            (polygons.length + 1),

        geometry:
            feature.geometry,

        areaBeforeHa:
            areaBeforeHaForGeometry(feature.geometry),

        areaAfterHa:
            areaAfterHaForGeometry(feature.geometry),

        sourceProjection:
            "EPSG:4326",

        workingProjection:
            exportProjection,

        projectedGeometry:
            geometryForProjection(feature.geometry, exportProjection)

    });


    selectedIndex =
        polygons.length - 1;


    stopCurrentOperation();


    renderPolygons();

    createPolygonList();

    updateToolbar();

    zoomSelected();


    setStatus(
        "New polygon created successfully."
    );
}


/* =========================================================
   DRAW NEW POLYLINE
========================================================= */

function activateDrawLine() {

    if (currentMode !== "select") cancelOperation();

    currentMode = "drawLine";
    selectedIndex = -1;
    operationPoints = [];

    prepareMapForOperation();
    setActiveTool("drawLineTool");
    showDrawingMessage("Polyline mode: click map to add vertices. Click ✓ Finish when complete.");
    startMapClickListener();
    updateToolbar();
    setStatus("Polyline mode active. Draw a line on the map.");
}


/* =========================================================
   ADD NEW POINT
========================================================= */

function activateAddPoint() {

    if (currentMode !== "select") cancelOperation();

    currentMode = "drawPoint";
    selectedIndex = -1;
    operationPoints = [];

    prepareMapForOperation();
    setActiveTool("addPointTool");
    showDrawingMessage("Point mode: click one location on the map, then click ✓ Finish.");
    startMapClickListener();
    updateToolbar();
    setStatus("Point mode active. Click the map to place a point.");
}


/* =========================================================
   FINISH NEW POLYLINE
========================================================= */

function finishDrawLine() {

    if (operationPoints.length < 2) {
        alert("At least 2 vertices are required for a polyline.");
        return;
    }

    const coordinates = operationPoints.map(function(p) {
        return [p.lng, p.lat];
    });

    saveHistory();

    polygons.push({
        id: "Polyline_" + (polygons.length + 1),
        name: "New Polyline " + (polygons.length + 1),
        geometry: turf.lineString(coordinates).geometry,
        areaBeforeHa: 0,
        areaAfterHa: 0,
        sourceProjection: "EPSG:4326",
        workingProjection: exportProjection,
        projectedGeometry: geometryForProjection(turf.lineString(coordinates).geometry, exportProjection)
    });

    selectedIndex = polygons.length - 1;
    stopCurrentOperation();
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomSelected();

    setStatus("New polyline created successfully.");
}


/* =========================================================
   FINISH NEW POINT
========================================================= */

function finishDrawPoint() {

    if (operationPoints.length < 1) {
        alert("Please click the map to place a point.");
        return;
    }

    const p = operationPoints[0];

    saveHistory();

    polygons.push({
        id: "Point_" + (polygons.length + 1),
        name: "New Point " + (polygons.length + 1),
        geometry: turf.point([p.lng, p.lat]).geometry,
        areaBeforeHa: 0,
        areaAfterHa: 0,
        sourceProjection: "EPSG:4326",
        workingProjection: exportProjection,
        projectedGeometry: geometryForProjection(turf.point([p.lng, p.lat]).geometry, exportProjection)
    });

    selectedIndex = polygons.length - 1;
    stopCurrentOperation();
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomSelected();

    setStatus("New point created successfully.");
}

/* =========================================================
   FINISH CLIP
========================================================= */

function finishClip() {


    if (operationPoints.length < 3) {

        alert(
            "At least 3 vertices are required for clipping."
        );

        return;
    }


    if (!Number.isInteger(selectedIndex) ||
        selectedIndex < 0 ||
        selectedIndex >= polygons.length ||
        !polygons[selectedIndex] ||
        !polygons[selectedIndex].geometry) {

        alert("Please select a polygon first.");

        return;
    }


    /* ---------------------------------------------------------
       Build a clean clipping polygon from the user's clicks.
       Consecutive duplicate vertices are removed and the ring is
       explicitly closed.  The selected parcel is NEVER replaced
       unless a valid difference result has been produced.
    --------------------------------------------------------- */
    const coordinates = [];

    operationPoints.forEach(function(p) {

        const point = [
            Number(p.lng),
            Number(p.lat)
        ];

        if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
            return;
        }

        const last = coordinates[coordinates.length - 1];

        if (!last ||
            Math.abs(last[0] - point[0]) > 1e-12 ||
            Math.abs(last[1] - point[1]) > 1e-12) {

            coordinates.push(point);
        }
    });


    if (coordinates.length < 3) {

        alert("The clipping area must contain at least 3 different vertices.");

        return;
    }


    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];

    if (Math.abs(first[0] - last[0]) > 1e-12 ||
        Math.abs(first[1] - last[1]) > 1e-12) {

        coordinates.push(first.slice());
    }


    if (coordinates.length < 4) {

        alert("The clipping area is not a valid polygon.");

        return;
    }


    let clipPolygon;

    try {

        clipPolygon = turf.polygon([coordinates]);

    }
    catch (error) {

        console.error(error);

        alert("Invalid clipping polygon.");

        return;
    }


    const selected = turf.feature(
        cloneData(polygons[selectedIndex].geometry)
    );


    /* ---------------------------------------------------------
       First verify that the clipping area actually touches the
       selected geometry.  This prevents a failed difference from
       accidentally clearing the parcel.
    --------------------------------------------------------- */
    let intersects = false;

    try {

        intersects = turf.booleanIntersects(
            selected,
            clipPolygon
        );

    }
    catch (error) {

        console.error(error);

        alert("Could not test polygon intersection.");

        return;
    }


    if (!intersects) {

        alert(
            "The clipping polygon does not overlap the selected polygon."
        );

        return;
    }


    let resultGeometry = null;


    /* ---------------------------------------------------------
       Use JSTS for the actual difference when available.
       This handles Polygon, Polygon-with-holes and MultiPolygon
       much more reliably than the older single Turf call.
    --------------------------------------------------------- */
    if (typeof jsts !== "undefined" &&
        jsts.io &&
        jsts.io.GeoJSONReader &&
        jsts.io.GeoJSONWriter) {

        try {

            const reader = new jsts.io.GeoJSONReader();
            const writer = new jsts.io.GeoJSONWriter();

            const selectedJsts = reader.read(selected.geometry);
            const clipJsts = reader.read(clipPolygon.geometry);

            const differenceJsts = selectedJsts.difference(clipJsts);

            resultGeometry = writer.write(differenceJsts);

        }
        catch (error) {

            console.warn(
                "JSTS clipping failed; trying Turf fallback.",
                error
            );

            resultGeometry = null;
        }
    }


    /* ---------------------------------------------------------
       Turf fallback.  This keeps Clip functional even if the
       JSTS library is unavailable or rejects an edge case.
    --------------------------------------------------------- */
    if (!resultGeometry) {

        try {

            const result = turf.difference(
                turf.featureCollection([
                    selected,
                    clipPolygon
                ])
            );

            if (result && result.geometry) {
                resultGeometry = result.geometry;
            }

        }
        catch (error) {

            console.error(error);

            alert(
                "Clipping failed:\n" +
                error.message
            );

            return;
        }
    }


    /* ---------------------------------------------------------
       A null/empty difference means the clipping polygon removed
       the complete selected feature.  Keep that state explicit as
       an empty MultiPolygon rather than leaving stale map graphics.
    --------------------------------------------------------- */
    if (!resultGeometry) {

        resultGeometry = {
            type: "MultiPolygon",
            coordinates: []
        };
    }


    /* Save history ONLY after a valid geometric operation has
       succeeded.  This makes Undo restore the exact pre-clip
       geometry. */
    saveHistory();


    polygons[selectedIndex].geometry = resultGeometry;


    /* Any previously projected copy is now stale; the current
       WGS84 geometry is the authoritative editable geometry. */
    if (Object.prototype.hasOwnProperty.call(
        polygons[selectedIndex],
        "projectedGeometry"
    )) {

        polygons[selectedIndex].projectedGeometry =
            geometryForProjection(
                polygons[selectedIndex].geometry,
                polygons[selectedIndex].workingProjection || exportProjection
            );
    }

    // Clip's Finish action commits the changed polygon to Edited.
    markFeatureEdited(polygons[selectedIndex]);
    syncProjectedGeometry(polygons[selectedIndex]);
    recalculateAreaAfter(selectedIndex);

    stopCurrentOperation();


    renderPolygons();

    createPolygonList();

    updateToolbar();


    setStatus(
        "✓ Clipping completed. The selected polygon was updated successfully."
    );
}



/* =========================================================
   SPLIT FALLBACK FOR CLIPPED / COMPLEX GEOMETRIES

   Clip can legitimately create:
   - a Polygon with interior holes, or
   - a MultiPolygon.

   The ring-based GIS Tools-style cutter above is ideal for a
   simple single-ring parcel, but it must not discard holes or
   fail after Clip. For these cases we use the SAME drawn cut
   line as a geometric divider and intersect the complete
   clipped geometry with the two sides of that line. This
   preserves holes and multipart geometry.
========================================================= */
function finishSplitComplexGeometry(item, selectedIndex) {

    if (!item || !item.geometry || operationPoints.length < 2) {
        return false;
    }

    const geometry = item.geometry;

    if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") {
        return false;
    }

    /* =========================================================
       ROBUST MULTI-VERTEX SPLIT

       Turf polygonize requires correctly noded linework.  The
       previous implementation tried to node the boundary with
       turf.lineSplit() and then polygonize the pieces, but that
       can fail when a multi-vertex cutter crosses a boundary
       segment at a non-vertex location.

       This version uses JSTS/JTS topology directly:
       1. Keep the COMPLETE user-drawn LineString.
       2. Convert the polygon boundary to linework.
       3. Union the boundary and cutter. JTS performs the required
          noding at every cutter/boundary intersection.
       4. Polygonize the noded graph.
       5. Keep only faces belonging to the original polygon.

       No buffer and no straight-line replacement is used, so the
       actual zig-zag cutter geometry is retained.
    ========================================================= */

    if (typeof jsts === "undefined" || !jsts.io || !jsts.operation || !jsts.operation.polygonize) {
        alert(
            "The geometry engine required for multi-vertex Split could not be loaded.\n\n" +
            "Please check your internet connection and reload the page."
        );
        return true;
    }

    const drawn = operationPoints.map(function(p) {
        return [Number(p.lng), Number(p.lat)];
    });

    const clean = [];

    drawn.forEach(function(pt) {
        if (
            Number.isFinite(pt[0]) &&
            Number.isFinite(pt[1]) &&
            (
                clean.length === 0 ||
                Math.abs(clean[clean.length - 1][0] - pt[0]) > 1e-12 ||
                Math.abs(clean[clean.length - 1][1] - pt[1]) > 1e-12
            )
        ) {
            clean.push(pt);
        }
    });

    if (clean.length < 2) {
        alert("The cutting line must contain at least two different points.");
        return true;
    }

    let cutter;

    try {
        cutter = turf.lineString(clean);
    } catch (error) {
        console.error("Multi-vertex cutter creation error:", error);
        alert("Could not create the cutting line.\n\n" + error.message);
        return true;
    }

    const reader = new jsts.io.GeoJSONReader();
    const writer = new jsts.io.GeoJSONWriter();
    const polygonizerClass = jsts.operation.polygonize.Polygonizer;

    let sourceGeometries = [];

    if (geometry.type === "Polygon") {
        sourceGeometries.push(turf.feature(cloneData(geometry)));
    } else {
        geometry.coordinates.forEach(function(coords) {
            sourceGeometries.push(turf.polygon(cloneData(coords)));
        });
    }

    const resultParts = [];

    try {
        sourceGeometries.forEach(function(sourceFeature) {

            /* GeoJSONReader.read() must receive the geometry object,
               not the GeoJSON Feature wrapper. */
            const sourceJsts = reader.read(sourceFeature.geometry);
            const cutterJsts = reader.read(cutter.geometry);

            /* Boundary includes the exterior ring and holes. */
            const boundaryJsts = sourceJsts.getBoundary();

            /*
             * The union is the critical topology step.  It nodes
             * the cutter wherever it intersects the boundary,
             * including intersections in the middle of a boundary
             * segment.  This is the step the previous Turf-only
             * implementation was missing reliably.
             */
            const noded = boundaryJsts.union(cutterJsts);

            const polygonizer = new polygonizerClass(true);
            polygonizer.add(noded);

            const polygonsCollection = polygonizer.getPolygons();
            const polygonsArray = polygonsCollection && polygonsCollection.array
                ? polygonsCollection.array
                : [];

            const componentPieces = [];

            polygonsArray.forEach(function(jstsPolygon) {
                try {
                    const candidateGeoJSON = writer.write(jstsPolygon);
                    const candidate = turf.feature(candidateGeoJSON);

                    if (!candidate.geometry || candidate.geometry.type !== "Polygon") {
                        return;
                    }

                    if (turf.area(candidate) <= 0) {
                        return;
                    }

                    /*
                     * The polygonizer can also produce faces outside
                     * the source polygon.  An interior point lets us
                     * keep only faces belonging to the source, while
                     * naturally excluding hole interiors.
                     */
                    const interior = turf.pointOnFeature(candidate);

                    if (
                        turf.booleanPointInPolygon(
                            interior,
                            sourceFeature,
                            { ignoreBoundary: false }
                        )
                    ) {
                        componentPieces.push(candidate);
                    }
                } catch (pieceError) {
                    console.warn("Ignoring polygonized face:", pieceError);
                }
            });

            /*
             * If the cutter does not actually divide this component,
             * retain it unchanged.  If it does, use every resulting
             * face.  Therefore a zig-zag cutter is never replaced by
             * a straight first-to-last segment.
             */
            if (componentPieces.length >= 2) {
                componentPieces.forEach(function(piece) {
                    resultParts.push(piece);
                });
            } else {
                resultParts.push(sourceFeature);
            }
        });

    } catch (error) {
        console.error("JSTS multi-vertex split error:", error);
        alert(
            "The cutting line could not split the selected polygon.\n\n" +
            error.message
        );
        return true;
    }

    if (resultParts.length < 2) {
        alert(
            "The cutting line did not divide the selected polygon.\n\n" +
            "Draw the complete multi-point line so that it enters the polygon boundary and exits the polygon boundary."
        );
        return true;
    }

    /* =========================================================
       Validate area before modifying the editor data.
    ========================================================= */

    const originalArea = turf.area(turf.feature(cloneData(geometry)));
    const resultArea = resultParts.reduce(function(sum, feature) {
        return sum + turf.area(feature);
    }, 0);

    const tolerance = Math.max(originalArea * 0.00001, 0.1);

    if (
        !Number.isFinite(originalArea) ||
        !Number.isFinite(resultArea) ||
        Math.abs(resultArea - originalArea) > tolerance
    ) {
        console.warn("JSTS split area check failed:", {
            originalArea: originalArea,
            resultArea: resultArea,
            difference: Math.abs(resultArea - originalArea)
        });

        alert(
            "The split result failed the area-preservation check.\n\n" +
            "The original polygon was not modified."
        );
        return true;
    }

    try {
        if (typeof turf.booleanValid === "function") {
            for (let i = 0; i < resultParts.length; i++) {
                if (!turf.booleanValid(resultParts[i])) {
                    alert(
                        "The split produced invalid geometry.\n\n" +
                        "Please redraw the cutting line without self-intersections."
                    );
                    return true;
                }
            }
        }
    } catch (error) {
        console.warn("JSTS split validity check could not be completed:", error);
    }

    saveHistory();

    const originalId = item.id || ("Polygon_" + (selectedIndex + 1));
    const originalName = item.name || ("Polygon " + (selectedIndex + 1));

    const newItems = resultParts.map(function(piece, index) {
        const child = cloneData(item);
        const suffix = String.fromCharCode(65 + index);
        child.id = originalId + "_" + suffix;
        child.name = originalName + " - Part " + suffix;
        child.geometry = piece.geometry;
        if (typeof syncProjectedGeometry === "function") syncProjectedGeometry(child);
        return child;
    });

    polygons.splice(selectedIndex, 1, ...newItems);
    selectedIndex = selectedIndex;

    stopCurrentOperation();
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomSelected();

    setStatus(
        "✓ Split completed using the complete multi-vertex cutting line. " +
        newItems.length + " polygon part(s) created."
    );

    return true;
}


/* =========================================================
   FINISH SPLIT

   The drawn line is treated as an infinite straight line.
   Two very large half-plane polygons are created from it.
   Intersecting the selected parcel with those two half-planes
   produces the two parcel parts.
========================================================= */



/* =========================================================
   SPLIT GEOMETRY SANITIZER

   Clip -> Split can leave a malformed vertex in a geometry.  JSTS
   then reports errors such as "non-noded intersection ... NaN".
   Split must never pass NaN/Infinity/Z values into JSTS.

   This helper creates a local 2D WGS84 copy for topology processing;
   the authoritative editor geometry is not changed until a valid
   split result has been produced.
========================================================= */
function sanitizeSplitGeometry(inputGeometry) {
    if (!inputGeometry || !inputGeometry.type) return null;

    function cleanRing(ring) {
        if (!Array.isArray(ring)) return null;

        const out = [];
        ring.forEach(function(coord) {
            if (!Array.isArray(coord) || coord.length < 2) return;

            const x = Number(coord[0]);
            const y = Number(coord[1]);

            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            if (Math.abs(x) > 180 || Math.abs(y) > 90) return;

            const point = [x, y];
            const prev = out[out.length - 1];

            if (!prev ||
                Math.abs(prev[0] - x) > 1e-12 ||
                Math.abs(prev[1] - y) > 1e-12) {
                out.push(point);
            }
        });

        if (out.length < 3) return null;

        const first = out[0];
        const last = out[out.length - 1];

        if (
            Math.abs(first[0] - last[0]) > 1e-12 ||
            Math.abs(first[1] - last[1]) > 1e-12
        ) {
            out.push([first[0], first[1]]);
        }

        if (out.length < 4) return null;
        return out;
    }

    function cleanPolygonCoordinates(coords) {
        if (!Array.isArray(coords)) return null;

        const rings = [];
        coords.forEach(function(ring) {
            const cleaned = cleanRing(ring);
            if (cleaned) rings.push(cleaned);
        });

        if (!rings.length) return null;
        return rings;
    }

    if (inputGeometry.type === "Polygon") {
        const coords = cleanPolygonCoordinates(inputGeometry.coordinates);
        return coords ? { type: "Polygon", coordinates: coords } : null;
    }

    if (inputGeometry.type === "MultiPolygon") {
        const polygons = [];
        (inputGeometry.coordinates || []).forEach(function(polyCoords) {
            const cleaned = cleanPolygonCoordinates(polyCoords);
            if (cleaned) polygons.push(cleaned);
        });

        return polygons.length
            ? { type: "MultiPolygon", coordinates: polygons }
            : null;
    }

    return null;
}

function reduceSplitPrecision(jstsGeometry) {
    if (!jstsGeometry || typeof jsts === "undefined") return jstsGeometry;

    try {
        if (
            jsts.precision &&
            jsts.precision.GeometryPrecisionReducer &&
            jsts.geom &&
            jsts.geom.PrecisionModel
        ) {
            /* ~1 mm-ish angular grid at the equator.  This is only
               for topology robustness; output remains WGS84. */
            const reducer = new jsts.precision.GeometryPrecisionReducer(
                new jsts.geom.PrecisionModel(10000000)
            );

            if (typeof reducer.setRemoveCollapsedComponents === "function") {
                reducer.setRemoveCollapsedComponents(true);
            }

            const reduced = reducer.reduce(jstsGeometry);
            if (reduced && !reduced.isEmpty()) return reduced;
        }
    } catch (e) {
        console.warn("Split precision reduction skipped:", e);
    }

    return jstsGeometry;
}

function planarGeometryArea(geometry) {
    if (!geometry) return 0;

    function ringArea(ring) {
        if (!Array.isArray(ring) || ring.length < 3) return 0;
        let sum = 0;
        for (let i = 0; i < ring.length; i++) {
            const a = ring[i];
            const b = ring[(i + 1) % ring.length];
            if (!Array.isArray(a) || !Array.isArray(b) ||
                !Number.isFinite(Number(a[0])) || !Number.isFinite(Number(a[1])) ||
                !Number.isFinite(Number(b[0])) || !Number.isFinite(Number(b[1]))) {
                return 0;
            }
            sum += Number(a[0]) * Number(b[1]) - Number(b[0]) * Number(a[1]);
        }
        return Math.abs(sum) / 2;
    }

    if (geometry.type === "Polygon") {
        if (!Array.isArray(geometry.coordinates) || !geometry.coordinates.length) return 0;
        let area = ringArea(geometry.coordinates[0]);
        for (let i = 1; i < geometry.coordinates.length; i++) {
            area -= ringArea(geometry.coordinates[i]);
        }
        return Math.max(0, area);
    }

    if (geometry.type === "MultiPolygon") {
        return (geometry.coordinates || []).reduce(function(sum, poly) {
            return sum + planarGeometryArea({ type: "Polygon", coordinates: poly });
        }, 0);
    }

    return 0;
}

function finishSplit() {

    if (selectedIndex < 0) {
        alert("Please select a polygon first.");
        return;
    }

    const item = polygons[selectedIndex];

    if (!item || !item.geometry ||
        (item.geometry.type !== "Polygon" && item.geometry.type !== "MultiPolygon")) {
        alert("GIS Tools-style Split requires a Polygon or MultiPolygon.");
        return;
    }

    if (operationPoints.length < 2) {
        alert("Please draw a cutting line using at least two points.");
        return;
    }

    /*
       IMPORTANT:
       This is the only Split implementation used by Finish.
       The complete user-drawn LineString is preserved.  It is
       NOT replaced by a line between the first and last points.

       The old ring-building implementation could reject a valid
       zig-zag when the cutter had several vertices.  JSTS is used
       here only for this Split operation; Draw, Clip, Merge, Edit,
       Save, Undo and Redo are not changed.
    */

    if (typeof jsts === "undefined" || !jsts.io ||
        !jsts.operation || !jsts.operation.polygonize) {
        alert(
            "The geometry engine required for Split could not be loaded.\n\n" +
            "Please reload the page and try again."
        );
        return;
    }

    const drawn = operationPoints.map(function(p) {
        return [Number(p.lng), Number(p.lat)];
    });

    const clean = [];

    drawn.forEach(function(pt) {
        if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return;
        if (
            clean.length === 0 ||
            Math.abs(clean[clean.length - 1][0] - pt[0]) > 1e-12 ||
            Math.abs(clean[clean.length - 1][1] - pt[1]) > 1e-12
        ) {
            clean.push(pt);
        }
    });

    if (clean.length < 2) {
        alert("The cutting line must contain at least two different points.");
        return;
    }

    const reader = new jsts.io.GeoJSONReader();
    const writer = new jsts.io.GeoJSONWriter();
    const Polygonizer = jsts.operation.polygonize.Polygonizer;

    function makeLine(coords) {
        return turf.lineString(coords);
    }

    function extendCutter(coords, sourceGeometry) {
        if (coords.length < 2) return coords.slice();

        const bbox = turf.bbox(turf.feature(sourceGeometry));
        const span = Math.max(
            Math.abs(bbox[2] - bbox[0]),
            Math.abs(bbox[3] - bbox[1]),
            0.000001
        );

        const extension = span * 20;
        const result = coords.map(function(pt) { return pt.slice(); });

        function extendPoint(a, b, distance) {
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const len = Math.sqrt(dx * dx + dy * dy);
            if (!Number.isFinite(len) || len < 1e-15) return null;
            return [
                a[0] - (dx / len) * distance,
                a[1] - (dy / len) * distance
            ];
        }

        function extendPointForward(a, b, distance) {
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const len = Math.sqrt(dx * dx + dy * dy);
            if (!Number.isFinite(len) || len < 1e-15) return null;
            return [
                b[0] + (dx / len) * distance,
                b[1] + (dy / len) * distance
            ];
        }

        const first = extendPoint(result[0], result[1], extension);
        const last = extendPointForward(
            result[result.length - 2],
            result[result.length - 1],
            extension
        );

        if (first) result.unshift(first);
        if (last) result.push(last);

        return result;
    }

    function asPolygonFeatures(geometry) {
        if (geometry.type === "Polygon") {
            return [turf.feature(cloneData(geometry))];
        }

        return geometry.coordinates.map(function(coords) {
            return turf.polygon(cloneData(coords));
        });
    }

    function collectPolygonComponents(feature) {
        if (!feature || !feature.geometry) return [];
        if (feature.geometry.type === "Polygon") return [feature];
        if (feature.geometry.type === "MultiPolygon") {
            return feature.geometry.coordinates.map(function(coords) {
                return turf.polygon(cloneData(coords));
            });
        }
        return [];
    }

    const resultParts = [];
    const sourceComponents = asPolygonFeatures(item.geometry);

    try {
        sourceComponents.forEach(function(sourceFeature) {

            const sourceGeometry = sourceFeature.geometry;
            const sourceJsts = reader.read(sourceGeometry);

            /*
               Use the EXTERIOR ring for polygonization.  This is
               important: putting hole boundaries into the initial
               polygonizer graph can create extra faces and dangling
               edges.  Holes are restored after the split below.
            */
            const exteriorJsts = sourceJsts.getExteriorRing();

            const extendedCoords = extendCutter(clean, sourceGeometry);
            const cutterFeature = makeLine(extendedCoords);
            const cutterJsts = reader.read(cutterFeature.geometry);

            /*
               Union performs the required noding where EVERY vertex
               and every cutter/boundary intersection occurs.  The
               original multi-vertex cutter is therefore retained.
            */
            const noded = exteriorJsts.union(cutterJsts);

            const polygonizer = new Polygonizer();
            polygonizer.add(noded);

            const polygonsCollection = polygonizer.getPolygons();
            const polygonsArray = polygonsCollection && polygonsCollection.array
                ? polygonsCollection.array
                : [];

            const componentPieces = [];

            polygonsArray.forEach(function(jstsPolygon) {
                try {
                    const geo = writer.write(jstsPolygon);
                    const candidate = turf.feature(geo);

                    if (!candidate.geometry || candidate.geometry.type !== "Polygon") {
                        return;
                    }

                    if (!Number.isFinite(turf.area(candidate)) || turf.area(candidate) <= 0) {
                        return;
                    }

                    /* Keep only polygonized faces whose interior belongs
                       to the original outer polygon. */
                    const probe = turf.pointOnFeature(candidate);
                    if (!turf.booleanPointInPolygon(probe, sourceFeature)) {
                        return;
                    }

                    componentPieces.push(candidate);
                }
                catch (pieceError) {
                    console.warn("Split polygonized face skipped:", pieceError);
                }
            });

            if (componentPieces.length < 2) {
                /* This component was not actually divided. */
                resultParts.push(sourceFeature);
                return;
            }

            /*
               Re-apply holes from the original polygon to every
               resulting piece.  Turf difference is used only for
               holes; it does not alter the cutter geometry.
            */
            const holes = Array.isArray(sourceGeometry.coordinates)
                ? sourceGeometry.coordinates.slice(1)
                : [];

            componentPieces.forEach(function(piece) {
                let pieces = [piece];

                holes.forEach(function(holeRing) {
                    if (!pieces.length) return;

                    const holeFeature = turf.polygon([cloneData(holeRing)]);
                    const nextPieces = [];

                    pieces.forEach(function(pieceFeature) {
                        try {
                            const diff = turf.difference(
                                turf.featureCollection([
                                    pieceFeature,
                                    holeFeature
                                ])
                            );

                            if (!diff) return;

                            collectPolygonComponents(diff).forEach(function(part) {
                                if (turf.area(part) > 0) nextPieces.push(part);
                            });
                        }
                        catch (holeError) {
                            console.warn("Split hole preservation skipped:", holeError);
                            nextPieces.push(pieceFeature);
                        }
                    });

                    pieces = nextPieces;
                });

                pieces.forEach(function(piece) {
                    if (turf.area(piece) > 0) resultParts.push(piece);
                });
            });
        });
    }
    catch (error) {
        console.error("Robust Split error:", error);
        alert(
            "The polygon could not be split.\n\n" +
            error.message
        );
        return;
    }

    /* If nothing was actually divided, do not modify the editor. */
    if (resultParts.length < 2) {
        alert(
            "The cutting line did not split the selected polygon.\n\n" +
            "Draw the line from outside the polygon, across the polygon, and back outside."
        );
        return;
    }

    /*
       Validate that the split preserves the source area.  This is
       intentionally done BEFORE saveHistory(), so a failed split
       cannot corrupt the undo stack or the selected geometry.
    */
    const originalArea = turf.area(turf.feature(cloneData(item.geometry)));
    const resultArea = resultParts.reduce(function(sum, feature) {
        return sum + turf.area(feature);
    }, 0);

    const areaTolerance = Math.max(
        originalArea * 0.00001,
        0.1
    );

    if (
        !Number.isFinite(originalArea) ||
        !Number.isFinite(resultArea) ||
        Math.abs(resultArea - originalArea) > areaTolerance
    ) {
        console.warn("Split area check failed:", {
            originalArea: originalArea,
            resultArea: resultArea,
            difference: Math.abs(resultArea - originalArea)
        });

        alert(
            "The split result failed the area-preservation check.\n\n" +
            "The original polygon was not modified."
        );
        return;
    }

    if (typeof turf.booleanValid === "function") {
        try {
            for (let i = 0; i < resultParts.length; i++) {
                if (!turf.booleanValid(resultParts[i])) {
                    alert(
                        "The split produced invalid geometry.\n\n" +
                        "Please redraw the cutting line without self-intersections."
                    );
                    return;
                }
            }
        }
        catch (validityError) {
            console.warn("Split validity check could not be completed:", validityError);
        }
    }

    saveHistory();

    const originalId = item.id || ("Polygon_" + (selectedIndex + 1));
    const originalName = item.name || ("Polygon " + (selectedIndex + 1));

    const newItems = resultParts.map(function(piece, index) {
        const child = cloneData(item);
        const suffix = String.fromCharCode(65 + index);
        child.id = originalId + "_" + suffix;
        child.name = originalName + " - Part " + suffix;
        child.geometry = piece.geometry;
        if (typeof syncProjectedGeometry === "function") syncProjectedGeometry(child);
        return child;
    });

    polygons.splice(selectedIndex, 1, ...newItems);

    selectedIndex = selectedIndex;

    stopCurrentOperation();
    renderPolygons();
    createPolygonList();
    updateToolbar();
    zoomSelected();

    setStatus(
        "✓ Split completed using the complete multi-vertex cutting line. " +
        newItems.length + " polygon part(s) created."
    );
}


/* =========================================================
   FINISH EDIT
========================================================= */




function finishEdit() {

    // Move the feature into the Edited category only after the user confirms Finish.
    if (selectedIndex >= 0 && polygons[selectedIndex]) {
        markFeatureEdited(polygons[selectedIndex]);
    }

    /* Save the pre-edit state so Undo restores the geometry exactly. */
    if (editOriginalGeometry && selectedIndex >= 0 && polygons[selectedIndex]) {
        const snapshot = cloneData(polygons);
        snapshot[selectedIndex].geometry = cloneData(editOriginalGeometry);
        undoStack.push(snapshot);
        redoStack = [];
    }

    editOriginalGeometry = null;

    stopCurrentOperation();


    renderPolygons();

    createPolygonList();

    updateToolbar();


    setStatus(
        "✓ Geometry updated successfully."
    );
}


/* =========================================================
   SAVE HISTORY
========================================================= */

function saveHistory(
    oldGeometryOverride = null
) {


    undoStack.push(
        cloneData(
            polygons
        )
    );


    redoStack = [];


    updateToolbar();
}


/* =========================================================
   STOP CURRENT OPERATION
========================================================= */

function stopCurrentOperation() {


    if (mapClickListener) {

        google.maps.event.removeListener(
            mapClickListener
        );

        mapClickListener =
            null;
    }


    clearOperationGraphics();


    clearEditVertices();


    mergeSelectedIndices =
        [];

    vertexEditMode = "drag";


    map.setOptions({

        draggableCursor:
            null,

        disableDoubleClickZoom:
            false

    });


    currentMode =
        "select";


    renderPolygons();


    hideDrawingMessage();


    setActiveTool(
        "selectTool"
    );


    updateToolbar();
}


/* =========================================================
   CANCEL CURRENT OPERATION
========================================================= */

function cancelOperation() {


    if (
        (currentMode === "edit" ||
         currentMode === "addVertex" ||
         currentMode === "deleteVertex") &&
        editOriginalGeometry
    ) {


        polygons[
            selectedIndex
        ].geometry =
            cloneData(
                editOriginalGeometry
            );

    }


    clearOperationGraphics();

    clearEditVertices();


    if (mapClickListener) {

        google.maps.event.removeListener(
            mapClickListener
        );

        mapClickListener =
            null;
    }


    operationPoints =
        [];


    mergeSelectedIndices =
        [];


    editOriginalGeometry =
        null;


    currentMode =
        "select";


    map.setOptions({

        draggableCursor:
            null,

        disableDoubleClickZoom:
            false

    });


    renderPolygons();

    createPolygonList();

    hideDrawingMessage();

    setActiveTool(
        "selectTool"
    );

    updateToolbar();


    setStatus(
        "Operation cancelled."
    );
}


/* =========================================================
   CLEAR OPERATION GRAPHICS
========================================================= */

function clearOperationGraphics() {


    if (
        operationPolyline
    ) {

        operationPolyline
            .setMap(null);

        operationPolyline =
            null;
    }


    if (
        operationPreviewPolygon
    ) {

        operationPreviewPolygon
            .setMap(null);

        operationPreviewPolygon =
            null;
    }


    operationVertices.forEach(
        function(vertex) {

            vertex.setMap(null);

        }
    );


    operationVertices =
        [];
}


/* =========================================================
   CLEAR EDIT VERTICES
========================================================= */

function clearEditVertices() {


    editVertices.forEach(
        function(vertex) {

            vertex.setMap(null);

        }
    );


    editVertices =
        [];
}


/* =========================================================
   COMPACT TOOLS / SUB-TOOLS
========================================================= */

function toggleToolGroup(id) {
    const group = document.getElementById(id);
    if (!group) return;

    // Keep exactly one Tools dropdown. Close any other legacy group if present.
    document.querySelectorAll(".tool-group.open").forEach(function(other) {
        if (other !== group) other.classList.remove("open");
    });

    group.classList.toggle("open");
}

// Close the single Tools dropdown when clicking elsewhere on the page.
document.addEventListener("click", function(event) {
    const group = document.getElementById("toolsGroup");
    if (!group) return;
    if (!group.contains(event.target)) group.classList.remove("open");
});


/* =========================================================
   CONVERT CROSSED POLYLINE TO POLYGON

   Uses JSTS polygonization so self-crossing / closed polyline
   linework is noded first and then converted into one Polygon
   or a MultiPolygon containing all closed faces. The original
   polyline is kept unchanged; a new polygon feature is created.
========================================================= */

function activatePolylineToPolygon() {

    if (selectedIndex < 0 || !polygons[selectedIndex]) {
        alert("Please select a polyline first.");
        return;
    }

    if (currentMode !== "select") {
        alert("Finish or cancel the current operation first.");
        return;
    }

    const source = polygons[selectedIndex];
    const geometry = source.geometry;

    if (!geometry || geometry.type !== "LineString") {
        alert("Polyline → Polygon requires a selected LineString polyline.");
        return;
    }

    if (typeof jsts === "undefined" || !jsts.io || !jsts.operation || !jsts.operation.polygonize) {
        alert(
            "The geometry engine required for Polyline → Polygon could not be loaded.\n\n" +
            "Please check your internet connection and reload the application."
        );
        return;
    }

    const clean = [];

    geometry.coordinates.forEach(function(coord) {
        if (!Array.isArray(coord) || coord.length < 2) return;

        const point = [Number(coord[0]), Number(coord[1])];

        if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return;

        if (
            clean.length === 0 ||
            Math.abs(clean[clean.length - 1][0] - point[0]) > 1e-12 ||
            Math.abs(clean[clean.length - 1][1] - point[1]) > 1e-12
        ) {
            clean.push(point);
        }
    });

    if (clean.length < 3) {
        alert("The selected polyline must contain at least 3 different vertices.");
        return;
    }

    /* IMPORTANT: Do NOT close an open polyline automatically.
       Only closed cycles created by the polyline's actual crossings
       are converted to polygons. Auto-closing would create an
       artificial edge between the start/end points and could produce
       an unwanted polygon at the polyline ends. */

    try {
        const reader = new jsts.io.GeoJSONReader();
        const writer = new jsts.io.GeoJSONWriter();
        const polygonizer = new jsts.operation.polygonize.Polygonizer(true);
        const lineFeature = turf.lineString(clean);
        const lineJsts = reader.read(lineFeature.geometry);

        /* Union the line with itself so JTS nodes every self-crossing. */
        const nodedLinework = lineJsts.union(lineJsts);
        polygonizer.add(nodedLinework);

        const collection = polygonizer.getPolygons();
        const polygonArray = collection && collection.array
            ? collection.array
            : [];

        const parts = [];

        polygonArray.forEach(function(jstsPolygon) {
            const geo = writer.write(jstsPolygon);
            if (!geo || geo.type !== "Polygon") return;

            const feature = turf.feature(geo);
            if (turf.area(feature) <= 0) return;

            parts.push(feature.geometry.coordinates);
        });

        if (parts.length === 0) {
            alert(
                "No closed polygon face could be created from this polyline.\n\n" +
                "Please draw a closed or self-crossing polyline that encloses an area."
            );
            return;
        }

        const newGeometry = parts.length === 1
            ? { type: "Polygon", coordinates: parts[0] }
            : { type: "MultiPolygon", coordinates: parts };

        saveHistory();

        const newIndex = polygons.length;
        polygons.push({
            id: "Polygon_" + (newIndex + 1),
            name: (source.name || "Polyline") + " — Polygon",
            geometry: newGeometry,
            areaBeforeHa: areaBeforeHaForGeometry(newGeometry),
            areaAfterHa: areaAfterHaForGeometry(newGeometry),
            sourceProjection: "EPSG:4326",
            workingProjection: exportProjection,
            projectedGeometry: geometryForProjection(newGeometry, exportProjection)
        });

        selectedIndex = newIndex;

        renderPolygons();
        createPolygonList();
        updateToolbar();
        zoomSelected();

        setStatus(
            "✓ Crossed polyline converted to " +
            (parts.length === 1 ? "a Polygon." : parts.length + " polygon faces (MultiPolygon).") +
            " Only closed areas formed by actual crossings were used; end tails were ignored."
        );
    }
    catch (error) {
        console.error("Polyline → Polygon conversion failed:", error);
        alert(
            "Polyline → Polygon conversion failed.\n\n" +
            (error && error.message ? error.message : "Unknown geometry error.")
        );
    }
}


/* =========================================================
   ACTIVE TOOL
========================================================= */

function setActiveTool(
    id
) {


    document
        .querySelectorAll(
            ".tool"
        )
        .forEach(
            function(button) {

                button.classList.remove(
                    "active"
                );

            }
        );


    const element =
        document.getElementById(
            id
        );


    if (element) {

        element.classList.add(
            "active"
        );

    }
}


/* =========================================================
   DRAWING MESSAGE
========================================================= */

function showDrawingMessage(
    text
) {

    const box =
        document.getElementById(
            "drawingMessage"
        );


    box.innerHTML =
        text;


    box.style.display =
        "block";
}


function hideDrawingMessage() {

    document
        .getElementById(
            "drawingMessage"
        )
        .style.display =
        "none";
}


/* =========================================================
   UPDATE TOOLBAR BUTTON STATES
========================================================= */

function updateToolbar() {

    const hasData = polygons.length > 0;
    const hasSelection = selectedIndex >= 0 && selectedIndex < polygons.length;
    const selectedType = hasSelection ? polygons[selectedIndex].geometry.type : "";
    const vertexCapable =
        hasSelection &&
        ["Polygon", "MultiPolygon", "LineString"].indexOf(selectedType) !== -1;

    const polylineToPolygonButton = document.getElementById("polylineToPolygonTool");
    if (polylineToPolygonButton) {
        polylineToPolygonButton.disabled =
            !hasSelection || selectedType !== "LineString" || currentMode !== "select";
    }

    const undoButton = document.getElementById("undoTool");
    if (undoButton) {
        undoButton.disabled =
            currentMode === "draw" || currentMode === "drawLine" || currentMode === "drawPoint" || currentMode === "clip"
                ? operationPoints.length === 0
                : undoStack.length === 0;
    }

    const redoButton = document.getElementById("redoTool");
    if (redoButton) {
        redoButton.disabled = currentMode !== "select" || redoStack.length === 0;
    }

    const deleteButton = document.getElementById("deleteTool");
    if (deleteButton) deleteButton.disabled = !hasSelection;

    const editButton = document.getElementById("editTool");
    if (editButton) {
        editButton.disabled = !hasSelection || currentMode !== "select";
    }

    const addVertexButton = document.getElementById("addVertexTool");
    if (addVertexButton) {
        addVertexButton.disabled = !vertexCapable || currentMode === "merge";
    }

    const deleteVertexButton = document.getElementById("deleteVertexTool");
    if (deleteVertexButton) {
        deleteVertexButton.disabled = !vertexCapable || currentMode === "merge";
    }

    const finishButton = document.getElementById("finishTool");
    if (finishButton) {
        finishButton.disabled =
            currentMode === "select" ||
            (currentMode === "merge" && mergeSelectedIndices.length < 2);
    }

    const cancelButton = document.getElementById("cancelTool");
    if (cancelButton) cancelButton.disabled = currentMode === "select";

    const saveButton = document.getElementById("saveTool");
    if (saveButton) saveButton.disabled = !hasData;
}

/* =========================================================
   CLONE DATA
========================================================= */

function cloneData(
    data
) {

    return JSON.parse(
        JSON.stringify(
            data
        )
    );
}


/* =========================================================
   ZOOM SELECTED
========================================================= */

function zoomSelected() {


    if (
        selectedIndex < 0
    )
        return;


    const feature =
        turf.feature(
            polygons[
                selectedIndex
            ].geometry
        );


    const bbox =
        turf.bbox(
            feature
        );


    const bounds =
        new google.maps.LatLngBounds();


    bounds.extend({

        lat:
            bbox[1],

        lng:
            bbox[0]

    });


    bounds.extend({

        lat:
            bbox[3],

        lng:
            bbox[2]

    });


    map.fitBounds(
        bounds
    );
}


/* =========================================================
   ZOOM ALL
========================================================= */

function zoomAll() {


    if (
        polygons.length === 0
    )
        return;


    const bounds =
        new google.maps.LatLngBounds();


    polygons.forEach(
        function(item) {


            if (
                !item.geometry ||
                !item.geometry.coordinates ||
                item.geometry.coordinates.length === 0
            )
                return;


            const bbox =
                turf.bbox(
                    turf.feature(
                        item.geometry
                    )
                );


            bounds.extend({

                lat:
                    bbox[1],

                lng:
                    bbox[0]

            });


            bounds.extend({

                lat:
                    bbox[3],

                lng:
                    bbox[2]

            });

        }
    );


    map.fitBounds(
        bounds
    );
}


/* =========================================================
   EXPORT PROJECTION / COORDINATE TRANSFORMATION

   The editor continues to work internally in WGS 84 longitude/latitude.
   The selected projection is the working/calculation CRS; KML coordinates remain WGS 84 for Google Earth compatibility.
   This keeps the map, editing, snapping and all other tools unchanged.
========================================================= */

let exportProjection = "EPSG:4326";
let reprojectProjection = "EPSG:32645";

const exportProjectionDefinitions = {
    "EPSG:4326": {
        label: "WGS 84 (Geographic)",
        epsg: "EPSG:4326",
        proj4: "+proj=longlat +datum=WGS84 +no_defs"
    },
    "EPSG:32642": {
        label: "WGS 84 / UTM Zone 42N",
        epsg: "EPSG:32642",
        proj4: "+proj=utm +zone=42 +datum=WGS84 +units=m +no_defs"
    },
    "EPSG:32643": {
        label: "WGS 84 / UTM Zone 43N",
        epsg: "EPSG:32643",
        proj4: "+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs"
    },
    "EPSG:32644": {
        label: "WGS 84 / UTM Zone 44N",
        epsg: "EPSG:32644",
        proj4: "+proj=utm +zone=44 +datum=WGS84 +units=m +no_defs"
    },
    "EPSG:32645": {
        label: "WGS 84 / UTM Zone 45N",
        epsg: "EPSG:32645",
        proj4: "+proj=utm +zone=45 +datum=WGS84 +units=m +no_defs"
    },
    "EPSG:32646": {
        label: "WGS 84 / UTM Zone 46N",
        epsg: "EPSG:32646",
        proj4: "+proj=utm +zone=46 +datum=WGS84 +units=m +no_defs"
    },
    "EPSG:32647": {
        label: "WGS 84 / UTM Zone 47N",
        epsg: "EPSG:32647",
        proj4: "+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs"
    }
};

function registerProjectionDefinition(epsg) {
    const definition = exportProjectionDefinitions[epsg];
    if (!definition) throw new Error("Unsupported projection: " + epsg);
    if (typeof proj4 === "undefined") {
        throw new Error("The coordinate transformation engine could not be loaded. Please check your internet connection and reload the application.");
    }
    if (!proj4.defs(definition.epsg)) {
        proj4.defs(definition.epsg, definition.proj4);
    }
    return definition;
}

function setExportProjection(value) {
    if (!exportProjectionDefinitions[value]) value = "EPSG:4326";
    exportProjection = value;
    const info = exportProjectionDefinitions[exportProjection];
    polygons.forEach(function(item) {
        if (!item || !item.geometry) return;
        item.workingProjection = exportProjection;
        item.projectedGeometry = geometryForProjection(item.geometry, exportProjection);
    });
    recalculateAllAreaAfter();
    createPolygonList();
    setStatus(
        "Working/export projection set to " + info.label + ". Area After values updated."
    );
}

function setReprojectProjection(value) {
    if (!exportProjectionDefinitions[value] || value === "EPSG:4326") {
        value = "EPSG:32645";
    }
    reprojectProjection = value;
    const info = exportProjectionDefinitions[reprojectProjection];
    const select = document.getElementById("reprojectProjectionSelect");
    if (select && select.value !== value) select.value = value;
    setStatus("Target projection selected: " + info.label + ". Click Reproject KML to transform the loaded dataset.");
}

function transformCoordinateForExport(coord) {
    if (!Array.isArray(coord) || coord.length < 2) return coord;
    if (exportProjection === "EPSG:4326") return coord.slice();

    const definition = registerProjectionDefinition(exportProjection);
    const transformed = proj4(
        "EPSG:4326",
        definition.epsg,
        [Number(coord[0]), Number(coord[1])]
    );

    if (!Array.isArray(transformed) || !Number.isFinite(transformed[0]) || !Number.isFinite(transformed[1])) {
        throw new Error("Invalid transformed coordinate encountered.");
    }

    if (coord.length > 2 && Number.isFinite(Number(coord[2]))) {
        return [transformed[0], transformed[1], Number(coord[2])];
    }
    return [transformed[0], transformed[1]];
}

function geometryForDisplay(geometry, sourceEpsg) {
    if (!geometry || !geometry.type || !sourceEpsg || sourceEpsg === "EPSG:4326") {
        return geometry ? JSON.parse(JSON.stringify(geometry)) : geometry;
    }

    const definition = registerProjectionDefinition(sourceEpsg);
    const clone = JSON.parse(JSON.stringify(geometry));

    function inverseNested(value) {
        if (
            Array.isArray(value) && value.length >= 2 &&
            typeof value[0] === "number" && typeof value[1] === "number"
        ) {
            const t = proj4(definition.epsg, "EPSG:4326", [Number(value[0]), Number(value[1])]);
            if (value.length > 2 && Number.isFinite(Number(value[2]))) return [t[0], t[1], Number(value[2])];
            return [t[0], t[1]];
        }
        if (Array.isArray(value)) return value.map(inverseNested);
        return value;
    }

    clone.coordinates = inverseNested(clone.coordinates);
    return clone;
}

function geometryForProjection(geometry, targetEpsg) {
    if (!geometry || !geometry.type || targetEpsg === "EPSG:4326") {
        return geometry ? JSON.parse(JSON.stringify(geometry)) : geometry;
    }

    const definition = registerProjectionDefinition(targetEpsg);
    const clone = JSON.parse(JSON.stringify(geometry));

    function transformNested(value) {
        if (
            Array.isArray(value) && value.length >= 2 &&
            typeof value[0] === "number" && typeof value[1] === "number"
        ) {
            const t = proj4("EPSG:4326", definition.epsg, [Number(value[0]), Number(value[1])]);
            if (value.length > 2 && Number.isFinite(Number(value[2]))) return [t[0], t[1], Number(value[2])];
            return [t[0], t[1]];
        }
        if (Array.isArray(value)) return value.map(transformNested);
        return value;
    }
    clone.coordinates = transformNested(clone.coordinates);
    return clone;
}

function geometryForExport(geometry) {
    return geometryForProjection(geometry, exportProjection);
}

/* =========================================================
   WORKING PROJECTION SYNC

   The editable/map geometry is ALWAYS WGS 84 longitude/latitude.
   The projected copy is only a calculation/export working copy.
   Keeping this separation prevents newly created/edited features
   from mixing UTM metre coordinates with Google Maps degrees.
========================================================= */
function syncProjectedGeometry(item) {
    if (!item || !item.geometry) return;
    const working = item.workingProjection || exportProjection || "EPSG:4326";
    item.workingProjection = working;
    item.projectedGeometry = geometryForProjection(item.geometry, working);
}

function syncAllProjectedGeometry() {
    polygons.forEach(function(item) {
        syncProjectedGeometry(item);
    });
}

function ringPlanarAreaSqM(ring) {
    if (!Array.isArray(ring) || ring.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (!Array.isArray(a) || !Array.isArray(b)) continue;
        sum += Number(a[0]) * Number(b[1]) - Number(b[0]) * Number(a[1]);
    }
    return Math.abs(sum) / 2;
}

function projectedAreaSqM(geometry, targetEpsg) {
    if (!geometry) return 0;
    if (geometry.type === "Polygon") {
        const projected = geometryForProjection(geometry, targetEpsg);
        if (!projected || !Array.isArray(projected.coordinates)) return 0;
        let area = 0;
        projected.coordinates.forEach(function(ring, index) {
            const a = ringPlanarAreaSqM(ring);
            area += index === 0 ? a : -a;
        });
        return Math.max(0, area);
    }
    if (geometry.type === "MultiPolygon") {
        return geometry.coordinates.reduce(function(sum, poly) {
            return sum + projectedAreaSqM({ type: "Polygon", coordinates: poly }, targetEpsg);
        }, 0);
    }
    return 0;
}

function areaBeforeHaForGeometry(geometry) {
    if (!geometry || (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")) return 0;
    try {
        return Number((turf.area(turf.feature(geometry)) / 10000).toFixed(6));
    } catch (e) {
        return 0;
    }
}

function areaAfterHaForGeometry(geometry, targetEpsg) {
    if (!geometry || (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon")) return 0;
    try {
        const epsg = targetEpsg || exportProjection;
        if (epsg === "EPSG:4326") {
            return Number((turf.area(turf.feature(geometry)) / 10000).toFixed(6));
        }
        registerProjectionDefinition(epsg);
        return Number((projectedAreaSqM(geometry, epsg) / 10000).toFixed(6));
    } catch (e) {
        console.warn("Area calculation failed:", e);
        return 0;
    }
}

function recalculateAreaAfter(index) {
    // Area attributes describe the CURRENT geometry, including any edits.
    // Area Before is the current WGS84/geodesic area; Area After is the
    // current area calculated in the selected working projection.
    function update(item) {
        if (!item || !item.geometry) return;
        item.areaBeforeHa = areaBeforeHaForGeometry(item.geometry);
        item.areaAfterHa = areaAfterHaForGeometry(
            item.geometry,
            item.workingProjection || exportProjection || "EPSG:4326"
        );
    }
    if (index !== undefined) {
        if (polygons[index]) update(polygons[index]);
        return;
    }
    polygons.forEach(update);
}

function recalculateAllAreaAfter() {
    recalculateAreaAfter();
}

function ensureAreaFields(item) {
    if (!item) return;
    if (!Number.isFinite(Number(item.areaBeforeHa))) {
        item.areaBeforeHa = areaBeforeHaForGeometry(item.geometry);
    } else {
        item.areaBeforeHa = Number(item.areaBeforeHa);
    }
    item.areaAfterHa = areaAfterHaForGeometry(item.geometry);
}

function featureAreaMetadata(item) {
    ensureAreaFields(item);
    return {
        before: Number(item.areaBeforeHa || 0).toFixed(6),
        after: Number(item.areaAfterHa || 0).toFixed(6)
    };
}

function getExportProjectionMetadata() {
    return exportProjectionDefinitions[exportProjection] || exportProjectionDefinitions["EPSG:4326"];
}
/* =========================================================
   DOWNLOAD / SAVE KML
========================================================= */

function downloadKML() {


    /* =========================================================
       SAVE THE CURRENT APPLICATION STATE

       Do not use renderedPolygons here.  The editable GIS geometry
       lives in the `polygons` array, so Save must always export that
       current data (including edits, clips and split results).
    ========================================================= */

    if (!Array.isArray(polygons) || polygons.length === 0) {

        alert(
            "No feature data available to save."
        );

        return false;
    }

    /* Recalculate area attributes from the latest edited geometry before
       exporting, then rebuild projected working copies from authoritative
       WGS84 coordinates. This ensures the downloaded KML contains both the
       final polygon geometry and matching current area values. */
    recalculateAllAreaAfter();
    syncAllProjectedGeometry();

    let kml =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<kml xmlns="http://www.opengis.net/kml/2.2">\n' +
        '<Document>\n' +
        '<name>Updated_KML</name>\n';


    /* =========================================================
       OUTLINE ONLY STYLE
    ========================================================= */

    const exportInfo = getExportProjectionMetadata();

    kml +=
        "<ExtendedData>\n" +
        "<Data name=\"coordinateSystem\"><value>" +
        escapeXML(exportInfo.label) +
        "</value></Data>\n" +
        "<Data name=\"epsg\"><value>" +
        escapeXML(exportInfo.epsg) +
        "</value></Data>\n" +
        "<Data name=\"coordinateProjection\"><value>EPSG:4326</value></Data>\n" +
        "<Data name=\"workingCoordinateSystem\"><value>" +
        escapeXML(exportInfo.label) +
        "</value></Data>\n" +
        "</ExtendedData>\n";

    kml += `
<Style id="outlineOnly">
    <LineStyle>
        <color>ff0000ff</color>
        <width>4</width>
    </LineStyle>
    <PolyStyle>
        <fill>0</fill>
        <outline>1</outline>
    </PolyStyle>
</Style>
`;


    let exportedCount = 0;
    let skippedCount = 0;


    polygons.forEach(function(item, index) {


        if (!item || !item.geometry) {
            skippedCount++;
            return;
        }


        let geometry;

        try {
            /* IMPORTANT: KML 2.2 coordinates are WGS 84 longitude/latitude.
               The selected UTM CRS remains the working/calculation CRS and
               is stored in ExtendedData, but projected metre coordinates are
               NEVER written into <coordinates>. This prevents Google Earth
               from drawing the UTM values as impossible longitudes/latitudes. */
            geometry = JSON.parse(JSON.stringify(item.geometry));
        }
        catch (error) {
            skippedCount++;
            console.error(
                "Save could not transform feature at index " + index + ":",
                error
            );
            return;
        }


        /* Export all geometry types supported by the editor. */
        if (["Polygon", "MultiPolygon", "LineString", "Point"].indexOf(geometry.type) === -1) {
            skippedCount++;
            console.warn(
                "Save skipped unsupported geometry at index " + index,
                geometry.type
            );
            return;
        }


        if (
            !Array.isArray(geometry.coordinates) ||
            geometry.coordinates.length === 0
        ) {
            skippedCount++;
            return;
        }


        let geometryKML = "";


        try {
            geometryKML = geometryToKML(geometry);
        }
        catch (error) {
            skippedCount++;
            console.error(
                "Save could not convert feature at index " + index + " to KML:",
                error
            );
            return;
        }


        if (!geometryKML.trim()) {
            skippedCount++;
            return;
        }


        const polygonName =
            item.name ||
            item.id ||
            ("Feature " + (index + 1));


        const areaMeta = featureAreaMetadata(item);

        /* Preserve the uploaded Placemark attribute table on export.  The
           editor stores KML Data/SimpleData fields in item.attributes; write
           every original field back as KML ExtendedData, then append/refresh
           the two calculated area fields.  Area values intentionally replace
           any stale source fields with the same names. */
        // Preserve the uploaded attribute names, values, and column order.
        // The two calculated area fields are always appended at the end and
        // refreshed on every save. KML has no standard field-width setting;
        // table column widths are controlled by the viewing application.
        const sourceAttributes = item.attributes || {};
        const orderedAttributeNames = Object.keys(sourceAttributes).filter(function(key) {
            return key !== "Area Before" && key !== "Area After";
        });
        orderedAttributeNames.push("Area Before", "Area After");

        const exportAttributes = Object.assign({}, sourceAttributes, {
            "Area Before": areaMeta.before,
            "Area After": areaMeta.after
        });

        const extendedDataKML = orderedAttributeNames.map(function(key) {
            const rawValue = exportAttributes[key];
            const value = rawValue === null || rawValue === undefined ? "" : String(rawValue);
            return "<Data name=\"" + escapeXML(key) + "\"><value>" +
                escapeXML(value) + "</value></Data>\n";
        }).join("");

        kml +=
            "<Placemark>\n" +
            "<name>" +
            escapeXML(polygonName) +
            "</name>\n" +
            "<ExtendedData>\n" +
            extendedDataKML +
            "</ExtendedData>\n" +
            "<styleUrl>#outlineOnly</styleUrl>\n" +
            geometryKML +
            "</Placemark>\n";


        exportedCount++;
    });


    if (exportedCount === 0) {

        alert(
            "Nothing could be saved. The feature geometry is empty or invalid."
        );

        return false;
    }


    kml +=
        "</Document>\n" +
        "</kml>";


    /* =========================================================
       CREATE A REAL KML FILE

       Add a UTF-8 BOM so Windows/Google Earth handles the generated
       XML reliably, especially when polygon names contain Unicode.
    ========================================================= */

    const blob =
        new Blob(
            ["\uFEFF", kml],
            {
                type:
                    "application/vnd.google-earth.kml+xml;charset=utf-8"
            }
        );


    const projectionFilePart =
        exportProjection === "EPSG:4326"
            ? "WGS84"
            : exportProjection.replace("EPSG:", "EPSG_");

    const filename =
        "Updated_KML_" +
        projectionFilePart +
        "_" +
        new Date().toISOString()
            .replace(/[:.]/g, "-") +
        ".kml";


    /* =========================================================
       BROWSER-SAFE DOWNLOAD

       The old implementation revoked the object URL immediately
       after link.click().  Some browsers can cancel the download
       before the file has been consumed.  Keep the URL alive briefly.
    ========================================================= */

    try {

        if (
            typeof navigator !== "undefined" &&
            typeof navigator.msSaveOrOpenBlob === "function"
        ) {

            navigator.msSaveOrOpenBlob(
                blob,
                filename
            );

        }
        else {

            const url =
                URL.createObjectURL(blob);

            const link =
                document.createElement("a");

            link.href = url;
            link.download = filename;
            link.style.display = "none";

            document.body.appendChild(link);
            link.click();

            /* Remove the temporary link after the click has been queued. */
            setTimeout(function() {
                if (link.parentNode) {
                    link.parentNode.removeChild(link);
                }
            }, 100);

            /* Do NOT revoke immediately; allow the browser to start saving. */
            setTimeout(function() {
                URL.revokeObjectURL(url);
            }, 2000);
        }

    }
    catch (error) {

        console.error("KML save failed:", error);

        alert(
            "The KML file could not be saved.\n\n" +
            (error && error.message ? error.message : "Unknown browser error.")
        );

        return false;
    }


    if (skippedCount > 0) {

        setStatus(
            "✓ KML saved in " +
            exportInfo.label +
            ": " +
            exportedCount +
            " feature(s) exported; " +
            skippedCount +
            " invalid/unsupported item(s) skipped."
        );

    }
    else {

        setStatus(
            "✓ KML saved successfully in " +
            exportInfo.label +
            ": " +
            exportedCount +
            " feature(s) exported."
        );
    }


    return true;
}

/* =========================================================
   GEOMETRY TO KML
========================================================= */

function geometryToKML(geometry) {

    let result = "";

    if (geometry.type === "Polygon") {
        result += "<Polygon>\n";
        geometry.coordinates.forEach(function(ring, index) {
            const boundary = index === 0 ? "outerBoundaryIs" : "innerBoundaryIs";
            result += "<" + boundary + ">\n<LinearRing>\n<coordinates>\n";
            result += ring.map(function(coord) {
                return coord[0] + "," + coord[1] + ",0";
            }).join(" ");
            result += "\n</coordinates>\n</LinearRing>\n</" + boundary + ">\n";
        });
        result += "</Polygon>\n";
    } else if (geometry.type === "MultiPolygon") {
        result += "<MultiGeometry>\n";
        geometry.coordinates.forEach(function(poly) {
            result += geometryToKML({ type: "Polygon", coordinates: poly });
        });
        result += "</MultiGeometry>\n";
    } else if (geometry.type === "LineString") {
        result += "<LineString>\n<coordinates>\n";
        result += geometry.coordinates.map(function(coord) {
            return coord[0] + "," + coord[1] + ",0";
        }).join(" ");
        result += "\n</coordinates>\n</LineString>\n";
    } else if (geometry.type === "Point") {
        result += "<Point>\n<coordinates>" +
            geometry.coordinates[0] + "," + geometry.coordinates[1] + ",0" +
            "</coordinates>\n</Point>\n";
    }

    return result;
}

/* =========================================================
   XML ESCAPE
========================================================= */

function escapeXML(
    value
) {

    return String(value)

        .replace(
            /&/g,
            "&amp;"
        )

        .replace(
            /</g,
            "&lt;"
        )

        .replace(
            />/g,
            "&gt;"
        )

        .replace(
            /"/g,
            "&quot;"
        )

        .replace(
            /'/g,
            "&apos;"
        );
}


/* =========================================================
   CLEAR EVERYTHING
========================================================= */

function clearEverything(
    showMessage = true
) {
    editedFeatureObjects = new WeakSet();



    currentMode =
        "select";


    if (mapClickListener) {

        google.maps.event.removeListener(
            mapClickListener
        );

        mapClickListener =
            null;
    }


    clearOperationGraphics();

    clearEditVertices();


    renderedPolygons.forEach(
        function(poly) {

            poly.setMap(null);

        }
    );


    renderedPolygons =
        [];


    polygons =
        [];


    selectedIndex =
        -1;


    operationPoints =
        [];


    undoStack =
        [];


    redoStack =
        [];


    editOriginalGeometry =
        null;

    editVertexRefs = [];
    vertexEditMode = "drag";


    const kmlFileInput =
        document.getElementById(
            "kmlFile"
        );

    if (kmlFileInput) {
        kmlFileInput.value = "";
    }

    updateReprojectControls(false);

    exportProjection = "EPSG:4326";

    const reprojectSelect = document.getElementById("reprojectProjectionSelect");
    if (reprojectSelect) reprojectSelect.value = reprojectProjection;

    const coordinateSystemElement =
        document.getElementById(
            "coordinateSystem"
        );

    if (coordinateSystemElement) {

        coordinateSystemElement.innerHTML =
            "<b>Working Coordinate System:</b> Not loaded";

    }


    document
        .getElementById(
            "polygonList"
        )
        .innerHTML =
        "No KML loaded.";


    hideDrawingMessage();


    if (map) {

        map.setOptions({

            draggableCursor:
                null,

            disableDoubleClickZoom:
                false

        });

    }


    updateToolbar();


    if (showMessage) {

        setStatus(
            "All data cleared."
        );

    }
}



/* UI-only popup helpers; GIS operations remain unchanged. */
function toggleBottomInfo(forceOpen) {
    const panel = document.getElementById("bottomInfoPopup");
    if (!panel) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : panel.classList.contains("collapsed");
    panel.classList.toggle("collapsed", !open);
}
function toggleWaybackPopup(forceOpen) {
    const panel = document.getElementById("waybackPopup");
    if (!panel) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : panel.classList.contains("collapsed");
    panel.classList.toggle("collapsed", !open);
}
function initializeCompactUi() {
    const list = document.getElementById("polygonList");
    const count = document.getElementById("featureCount");
    if (!list || !count || list.dataset.countObserver === "1") return;
    const update = () => {
        const n = list.querySelectorAll(".polygon-item").length;
        count.textContent = n + (n === 1 ? " feature" : " features");
    };
    new MutationObserver(update).observe(list, { childList: true, subtree: true });
    list.dataset.countObserver = "1";
    update();
}
