/** Choose an eligible broadcast station without modifying the current track.
 * The physical station keys share catalog ordering with the radio browser.
 * Empty entries (e.g. not-yet-loaded preview channels) are not selectable. */
export type TunableStation = { id: string; tracks: readonly unknown[] };
export function adjacentStationId(stations: readonly TunableStation[], currentId: string | null, direction: number): string | null {
  if (!Number.isFinite(direction) || direction === 0) return null;
  const valid = stations.filter(station => station.id && station.tracks.length > 0);
  if (valid.length === 0) return null;
  const step = direction > 0 ? 1 : -1;
  const index = valid.findIndex(station => station.id === currentId);
  return valid[index < 0 ? (step > 0 ? 0 : valid.length - 1) : (index + step + valid.length) % valid.length].id;
}
