/**
 * App-wide settings. Change names, keys and links here — no other file needs editing.
 */
export const APP = {
  name: "KML GIS Editor",
  tagline: "Land parcel editing with Google Earth area",
  department: "Geospatial Data Services",
  version: "2.0.0",
} as const;

/** Backend API base URL. Set VITE_API_BASE_URL in .env to override. */
export const API_BASE_URL: string = (
  import.meta.env.VITE_API_BASE_URL || "https://gis-edit-backend-git-13977221722.asia-south2.run.app"
).replace(/\/+$/, "");

/** Google Maps key. Put your own in a .env file as VITE_GOOGLE_MAPS_KEY to override. */
export const GOOGLE_MAPS_KEY: string =
  import.meta.env.VITE_GOOGLE_MAPS_KEY || "AIzaSyDYMH6FgbM5lphawDk1vc_DNipWXX_ITOU";

/** Scripts loaded in this exact order before the map starts. */
export const ENGINE_SCRIPTS: string[] = [
  "https://cdn.jsdelivr.net/npm/@turf/turf@7/turf.min.js",
  "https://cdn.jsdelivr.net/npm/jsts@2.12.1/dist/jsts.min.js",
  "https://cdn.jsdelivr.net/npm/proj4@2.15.0/dist/proj4.js",
  "engine/legacy-engine.js", // GIS engine (served from /public/engine)
  "engine/google-earth-area.js", // Google Earth spherical area + live snapshot
];

export const GOOGLE_MAPS_URL = (key: string) =>
  `https://maps.googleapis.com/maps/api/js?key=${key}&callback=initMap`;
