/**
 * The Main behind the house and the world's extents, shared by the street, the ground in section
 * and the skyline across the river (its own module, so they can share them without importing the
 * street that imports them).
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

/**
 * How far the ground reaches: sideways and back, so a ray a hair below level from the highest
 * tilted camera still meets land before the far plane; and toward (past) the camera.
 */
export const SIDE = 2500;
export const WORLD_END = -2500;
export const NEAR = 70;
/** Our quay's sandstone coping, along the yards' back edge, a hand above the ground. */
export const COPING = { depth: 0.8, rise: 0.12 } as const;
/** Our ground ends at the coping's back. */
export const BACK = RIVER.zNear + COPING.depth;
