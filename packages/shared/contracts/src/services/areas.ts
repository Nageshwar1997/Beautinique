// What identity's and notify's contracts take from the places of logistics, in a file of its own: an
// app's first load has these without the routes and forms of logistics (D-506).

/** A place's LGD code in an address: 1 to 999999, as it is written, with no 0 before it. */
export const LGD_CODE = /^[1-9]\d{0,5}$/;

/** The levels with a switch: Master's state, Super Admin's district, Admin's sub-district and its hub. */
export const AREA_LEVELS = ['state', 'district', 'subDistrict'] as const;
export type AreaLevel = (typeof AREA_LEVELS)[number];
