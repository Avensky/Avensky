const phases = {
  warning: "First wall approaching",
  first_wall: "First wall · Strong crosswinds",
  eye: "In the eye · Second wall ahead",
  second_wall: "Second wall · Wind reversed",
  receding: "Winds easing · Roads still wet",
  all_clear: "All clear · Roads still wet",
} as const;

export interface StormEvent {
  world_id: number;
  map_revision: string;
  event_id: string;
  kind: "hurricane";
  route_id: "bin-barrio-approach-0";
  anchor: [number, number, number];
  phase: keyof typeof phases;
  starts_at: number;
  registration_ends_at: number;
  phase_ends_at: number;
  ends_at: number;
}

export function isStormEvent(value: unknown, seconds: unknown): value is StormEvent {
  if (!value || typeof value !== "object" || typeof seconds !== "number" || !Number.isFinite(seconds)) return false;
  const e = value as StormEvent;
  return Number.isSafeInteger(e.world_id) && e.world_id >= 0 &&
    typeof e.map_revision === "string" && /^[a-f0-9]{64}$/.test(e.map_revision) &&
    typeof e.event_id === "string" && e.event_id.length > 0 && e.event_id.length <= 128 &&
    e.kind === "hurricane" && e.route_id === "bin-barrio-approach-0" &&
    Array.isArray(e.anchor) && e.anchor.length === 3 && e.anchor.every(Number.isFinite) &&
    typeof e.phase === "string" && Object.hasOwn(phases, e.phase) &&
    [e.starts_at, e.registration_ends_at, e.phase_ends_at, e.ends_at].every(Number.isFinite) &&
    e.starts_at >= 0 && e.starts_at <= seconds && e.starts_at < e.registration_ends_at &&
    seconds < e.phase_ends_at && e.phase_ends_at <= e.ends_at &&
    (e.phase === "warning" ? e.phase_ends_at === e.registration_ends_at : e.registration_ends_at <= seconds);
}

type Room = { map_id: string; combat_world_id?: number; map_revision?: string; combat_allowed?: boolean };
type Motion = { connected: boolean; room_id: number | null; snapshot: {
  storm_event?: StormEvent; match_state?: unknown; simulation_time_s?: number;
} | null };

export function activeHurricane({ connected, room_id, snapshot }: Motion, map?: Room | null) {
  const event = snapshot?.storm_event;
  if (!connected || !snapshot || !event || snapshot.match_state || map?.map_id !== "binational_practice" ||
      map.combat_allowed || map.combat_world_id !== room_id || event.world_id !== room_id ||
      event.map_revision !== map.map_revision || snapshot.simulation_time_s === undefined ||
      snapshot.simulation_time_s < event.starts_at || snapshot.simulation_time_s >= event.phase_ends_at) return null;
  return event;
}

export function hurricaneMessage(event: StormEvent, seconds: number) {
  if (event.phase !== "warning") return phases[event.phase];
  return "First wall in " + Math.max(1, Math.ceil(event.registration_ends_at - seconds)) + "s";
}

export function nearbyHurricane(event: StormEvent, position: readonly number[], seconds: number) {
  const [x, y, z] = event.anchor;
  if (seconds < event.starts_at || seconds >= event.phase_ends_at ||
      Math.abs(position[1] - y) > 4 || Math.hypot(position[0] - x, position[2] - z) > 320) return null;
  return hurricaneMessage(event, seconds) + (event.phase === "warning" ? " · Mission Log" : "");
}
