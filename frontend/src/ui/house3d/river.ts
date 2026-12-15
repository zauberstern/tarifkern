/**
 * The Main behind the house, shared by the street and the skyline across it (its own module, so
 * the skyline can stand on the far bank without importing the street that imports it).
 */

/**
 * The river: our quay's edge (`zNear`), the far bank's quay wall (`zFar`), and the water's level,
 * below the ground on both sides.
 */
export const RIVER = { zNear: -30, zFar: -90, y: -1.5 } as const;
/** Where the far bank's quay wall faces the river; the city stands beyond it. */
export const FAR_BANK_Z = RIVER.zFar;
/** The far bank's top: its quay wall's coping and the flat land behind it. */
export const HORIZON_Y = 0.5;
