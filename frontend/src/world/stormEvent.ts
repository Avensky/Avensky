import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };

const phases = {
  warning: "First wall approaching",
  first_wall: "First wall · Strong crosswinds",
  eye: "Eye at crossing · Second wall ahead",
  second_wall: "Second wall · Wind reversed",
  receding: "Winds easing · Roads still wet",
  all_clear: "All clear · Roads still wet",
} as const;

const tornadoPhases = {
  warning: "Touchdown approaching",
  crossing: "Tornado crossing · Keep to the pavement",
  lifting: "Funnel lifting · Stay off the strip",
  all_clear: "All clear · Watch for road crews",
} as const;

type Point3 = [number, number, number];
export interface StormRefuge {
  turn: Point3;
  bays: [Point3, Point3];
  radius: number;
  hold_seconds: number;
  secure_by: number;
}

const validPoint = (point: unknown): point is Point3 =>
  Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);

function validRefuge(e: StormEvent) {
  const r = e.refuge;
  return r === undefined || (!!r && validPoint(r.turn) && Array.isArray(r.bays) && r.bays.length === 2 &&
    r.bays.every(validPoint) && Number.isFinite(r.radius) && r.radius > 0 && r.radius <= 10 &&
    Number.isSafeInteger(r.hold_seconds) && r.hold_seconds > 0 && r.hold_seconds <= 10 &&
    Number.isFinite(r.secure_by) && r.secure_by > e.registration_ends_at && r.secure_by < e.ends_at);
}

export interface StormEscape {
  from: [number, number];
  to: [number, number];
  gates: [Point3, Point3];
  radius: number;
}

function validRoute(e: StormEvent, seconds: number) {
  if (e.kind === "hurricane") return e.route_id === "bin-barrio-approach-0" &&
    e.escape === undefined && validRefuge(e) && Object.hasOwn(phases, e.phase);
  const t = e.escape;
  if (e.kind !== "tornado" || e.route_id !== "university-storm-sand" || e.refuge !== undefined ||
      !t || t.radius !== cycle.tornado.radius || !Array.isArray(t.gates) || t.gates.length !== 2 || !t.gates.every(validPoint) ||
      ![t.from, t.to].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return false;
  const [x, y, z] = e.anchor;
  const [west, east] = t.gates;
  const age = seconds - e.starts_at;
  const touch = cycle.tornado.leadSeconds;
  const lift = touch + cycle.tornado.crossingSeconds;
  const gone = lift + cycle.tornado.liftSeconds;
  const [phase, end] = age < touch ? ["warning", touch] as const : age < lift ? ["crossing", lift] as const :
    age < gone ? ["lifting", gone] as const : ["all_clear", gone + 8] as const;
  return e.phase === phase && e.phase_ends_at === e.starts_at + end &&
    e.registration_ends_at === e.starts_at + touch && e.ends_at === e.starts_at + gone + 8 &&
    Math.abs(Math.hypot(t.from[0] - t.to[0], t.from[1] - t.to[1]) - 70) < .03 &&
    Math.hypot(t.from[0] + t.to[0] - 2*x, t.from[1] + t.to[1] - 2*z) < .03 &&
    west[0] < x && east[0] > x && t.gates.every(([gx, gy, gz]) =>
      Math.abs(gy - y) < 1 && Math.abs(Math.abs(gx - x) - 39) < 1 && Math.abs(gz - z - 15.8) < 1);
}

export interface StormEvent {
  escape?: StormEscape;
  refuge?: StormRefuge;
  world_id: number;
  map_revision: string;
  event_id: string;
  kind: "hurricane" | "tornado";
  route_id: "bin-barrio-approach-0" | "university-storm-sand";
  anchor: [number, number, number];
  phase: keyof typeof phases | keyof typeof tornadoPhases;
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
    validPoint(e.anchor) && typeof e.phase === "string" && validRoute(e, seconds) &&
    [e.starts_at, e.registration_ends_at, e.phase_ends_at, e.ends_at].every(Number.isFinite) &&
    e.starts_at >= 0 && e.starts_at <= seconds && e.starts_at < e.registration_ends_at &&
    seconds < e.phase_ends_at && e.phase_ends_at <= e.ends_at &&
    (e.phase === "warning" ? e.phase_ends_at === e.registration_ends_at : e.registration_ends_at <= seconds);
}

type Room = { map_id: string; combat_world_id?: number; map_revision?: string; combat_allowed?: boolean;
  tornado_route?: { from: [number, number]; to: [number, number]; y: number } };
type Motion = { connected: boolean; room_id: number | null; snapshot: {
  storm_event?: StormEvent; match_state?: unknown; simulation_time_s?: number;
} | null };

export function activeStorm({ connected, room_id, snapshot }: Motion, map?: Room | null) {
  const event = snapshot?.storm_event;
  if (!connected || !snapshot || !event || snapshot.match_state || map?.map_id !== "binational_practice" ||
      map.combat_allowed || map.combat_world_id !== room_id || event.world_id !== room_id ||
      event.map_revision !== map.map_revision || snapshot.simulation_time_s === undefined ||
      snapshot.simulation_time_s < event.starts_at || snapshot.simulation_time_s >= event.phase_ends_at) return null;
  if (event.kind === "tornado") {
    const path = map.tornado_route;
    const t = event.escape;
    if (!t || !path || Math.abs(path.y - event.anchor[1]) > .01 ||
        t.from.some((v, i) => v !== path.from[i]) || t.to.some((v, i) => v !== path.to[i])) return null;
  }
  return event;
}

export function activeHurricane(state: Motion, map?: Room | null) {
  const event = activeStorm(state, map);
  return event?.kind === "hurricane" ? event : null;
}

export function hurricaneMessage(event: StormEvent, seconds: number) {
  if (event.kind === "tornado") {
    if (event.phase === "warning") return "Touchdown in " + Math.max(1, Math.ceil(event.registration_ends_at - seconds)) + "s";
    return tornadoPhases[event.phase as keyof typeof tornadoPhases];
  }
  if (event.phase !== "warning") return phases[event.phase as keyof typeof phases];
  return "First wall in " + Math.max(1, Math.ceil(event.registration_ends_at - seconds)) + "s";
}

export function nearbyHurricane(event: StormEvent, position: readonly number[], seconds: number) {
  const [x, y, z] = event.anchor;
  if (seconds < event.starts_at || seconds >= event.phase_ends_at ||
      Math.abs(position[1] - y) > 4 || Math.hypot(position[0] - x, position[2] - z) > 320) return null;
  return hurricaneMessage(event, seconds) + (event.phase === "warning" ? " · Mission Log" : "");
}
