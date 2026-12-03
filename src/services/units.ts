/** Area / length formatting used by the Parcel Details panel. */
export const SQM_PER_HA = 10_000;
export const SQM_PER_ACRE = 4046.8564224;
export const SQFT_PER_SQM = 10.7639104;

const nf = (digits: number) =>
  new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const fmt = (value: number, digits = 2) => nf(digits).format(value);
export const fmtCoord = (value: number) => value.toFixed(7);

export function fmtLength(m: number): string {
  return m >= 1000 ? `${fmt(m / 1000, 3)} km` : `${fmt(m, 2)} m`;
}
