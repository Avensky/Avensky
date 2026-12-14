type Mark = [number, number, number, number, number];
type Vec = [number, number, number];
export type Patrol = { id: number; pose: Vec; next: Vec; stopped: boolean; since: number | null; target: Vec | null; pulling: boolean };
export type Cable = { from: Vec; to: Vec; pulling: boolean };
export type Ground = { world_id: number; tracks: Mark[]; patrols: Patrol[]; cables: Cable[]; time: number };
let latest: Ground | undefined;

const vector = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function receiveGround(value: Ground | undefined, world: number | null) {
  if (!value) { latest = undefined; return; }
  if (value.world_id !== world || !Number.isFinite(value.time) ||
      !Array.isArray(value.patrols) || value.patrols.length > 5 ||
      !value.patrols.every(p => p && Number.isInteger(p.id) && p.id >= 0 && p.id < 5 &&
        vector(p.pose) && vector(p.next) && (p.target === null || vector(p.target)) &&
        typeof p.stopped === "boolean" && typeof p.pulling === "boolean" &&
        (p.since === null || Number.isFinite(p.since))) ||
      !Array.isArray(value.cables) || value.cables.length > 8 ||
      !value.cables.every(c => c && vector(c.from) && vector(c.to) && typeof c.pulling === "boolean") ||
      !Array.isArray(value.tracks) || value.tracks.length > 96 ||
      !value.tracks.every(row => Array.isArray(row) && row.length === 5 && row.every(Number.isFinite))) return;
  latest = value;
}

export function groundAt(world: number | null, time: number) {
  if (latest && latest.world_id === world && time >= latest.time - 0.6 && time < latest.time + 1.6) return latest;
}
