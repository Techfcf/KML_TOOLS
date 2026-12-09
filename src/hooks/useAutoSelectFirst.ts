import type { LiveSnapshot } from "../types/engine";

/**
 * Previously auto-selected parcel 1 on upload. Now boundaries appear on the map
 * only for parcels whose checkbox is checked by the user.
 */
export function useAutoSelectFirst(_snap: LiveSnapshot | null) {
  // Intentionally a no-op so freshly loaded KMLs wait for checkbox selection.
}
