/**
 * Which KML fields are shown as "Parcel ID" and "Farmer name".
 * The first matching field (in this order) wins. Matching ignores case,
 * spaces and underscores. Add your own field names here if they differ.
 */
export const PARCEL_ID_FIELDS: RegExp[] = [
  /^parcelid$/, /^parcelno$/, /^plotid$/, /^plotno$/, /^landid$/,
  /khasra/, /survey/, /^gatno$/, /^gutno$/, /^ulpin$/, /^fieldid$/, /^farmid$/,
  /^id$/, /^kmlid$/,
];

export const FARMER_NAME_FIELDS: RegExp[] = [
  /farmername/, /^farmer$/, /kisan/, /ownername/, /^owner$/, /growername/, /^grower$/,
  /cultivator/, /landowner/, /khatedar/, /beneficiary/,
];
