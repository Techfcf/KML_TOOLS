import { FARMER_NAME_FIELDS, PARCEL_ID_FIELDS } from "../config/parcelFields";

export interface ParcelInfo {
  parcelId: string;
  farmerName: string;
}

const norm = (key: string) => key.toLowerCase().replace(/[\s_\-.:/()]+/g, "");

/** Google Earth KMLs often keep fields as an HTML table inside <description>. */
function fieldsFromDescription(html: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!html || !/<t[dh][\s>]/i.test(html)) return out;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("tr").forEach((tr) => {
    const cells = tr.querySelectorAll("td,th");
    if (cells.length >= 2) {
      const key = cells[0].textContent?.trim();
      const value = cells[1].textContent?.trim();
      if (key && value) out[key] = value;
    }
  });
  return out;
}

function pick(fields: Record<string, string>, patterns: RegExp[]): string {
  const entries = Object.entries(fields).filter(([, v]) => v && String(v).trim());
  for (const pattern of patterns) {
    const hit = entries.find(([k]) => pattern.test(norm(k)));
    if (hit) return String(hit[1]).trim();
  }
  return "";
}

const cache = new Map<string, ParcelInfo>();

/** Finds Parcel ID and Farmer name in a parcel's KML fields. */
export function parcelInfo(attributes: Record<string, string>, featureId: string): ParcelInfo {
  const key = JSON.stringify(attributes) + featureId;
  const hit = cache.get(key);
  if (hit) return hit;
  const fields = { ...fieldsFromDescription(attributes.Description), ...attributes };
  const info = {
    parcelId: pick(fields, PARCEL_ID_FIELDS) || featureId,
    farmerName: pick(fields, FARMER_NAME_FIELDS),
  };
  cache.set(key, info);
  return info;
}
