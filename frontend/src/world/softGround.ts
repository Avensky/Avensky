type Mark = [number, number, number, number, number];
type Ground = { world_id: number; tracks: Mark[]; patrol: number | null; stopped: boolean; time: number; hailed: boolean };
let latest: Ground | undefined;

export function receiveGround(value: Ground | undefined, world: number | null) {
  if (!value) { latest = undefined; return; }
  if (value.world_id !== world || !Number.isFinite(value.time) ||
      (value.patrol !== null && !Number.isFinite(value.patrol)) ||
      !Array.isArray(value.tracks) || value.tracks.length > 96 ||
      !value.tracks.every(row => Array.isArray(row) && row.length === 5 && row.every(Number.isFinite))) return;
  latest = value;
}

export function groundAt(world: number | null, time: number) {
  if (latest && latest.world_id === world && time >= latest.time - 0.6 && time < latest.time + 1.6) return latest;
}

// Same rounded South Avenue loop as the server's 42 m hail check.
export function towPose(time: number) {
  const arc = Math.PI * 5, d = time * 7 % (360 + 2 * arc);
  if (d < 180) return [-334 + d, -265, Math.PI / 2];
  if (d < 180 + arc) {
    const t = (d - 180) / 5;
    return [-154 + 5 * Math.sin(t), -270 + 5 * Math.cos(t), Math.PI / 2 + t];
  }
  if (d < 360 + arc) return [-154 - (d - 180 - arc), -275, -Math.PI / 2];
  const t = (d - 360 - arc) / 5;
  return [-334 - 5 * Math.sin(t), -270 - 5 * Math.cos(t), -Math.PI / 2 + t];
}
