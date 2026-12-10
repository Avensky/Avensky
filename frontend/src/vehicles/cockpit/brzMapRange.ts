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
