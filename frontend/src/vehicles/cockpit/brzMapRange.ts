/** The original head unit changes zoom without adding buttons or a separate map. */
export type NativeMapRange = 240 | 480 | 960;
export const DEFAULT_NATIVE_MAP_RANGE: NativeMapRange = 480;
export function sanitizeNativeMapRange(range: unknown): NativeMapRange {
  return range === 240 || range === 480 || range === 960 ? range : DEFAULT_NATIVE_MAP_RANGE;
}
/** Close streets → regional overview → normal drive, starting from 480 m. */
export function nextNativeMapRange(range: unknown): NativeMapRange {
  const current = sanitizeNativeMapRange(range);
  return current === 480 ? 240 : current === 240 ? 960 : 480;
}

/** Inverse of the native glass's heading-up rotation. The pointer arrives in
 * the console's local UV coordinates, after CSS perspective correction. */
export function nativeMapDestination(
  u: number, v: number, range: NativeMapRange,
  pose: { x: number | null; z: number | null; yaw: number | null },
) {
  if (pose.x === null || pose.z === null || !Number.isFinite(pose.x + pose.z) ||
      !(u >= 0 && u <= 1 && v >= 53 / 480 && v <= 1)) return;
  const dx = (u - .5) * range * 1024 / 480;
  const dz = (v - .5) * range;
  const angle = (180 - (pose.yaw ?? 0)) * Math.PI / 180;
  if (!Number.isFinite(angle)) return;
  return {
    x: pose.x + dx * Math.cos(angle) - dz * Math.sin(angle),
    z: pose.z + dx * Math.sin(angle) + dz * Math.cos(angle),
  };
}
