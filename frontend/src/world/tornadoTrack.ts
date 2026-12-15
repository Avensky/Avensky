import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import type { MapSnapshot } from "../store/world/worldStore.ts";
import { roadWetness, smooth, weatherAt, weatherSchedule } from "./weather.ts";

import { reliefFor } from "./terrainWeather.ts";

const path = cycle.tornado;

type Track = NonNullable<MapSnapshot["tornado_route"]>;
export type TornadoSite = boolean | Track;
const harbor: Track = { from: [path.fromX, path.z], to: [path.toX, path.z], y: 0 };

// Only the server can admit a route. Never reconstruct one from editor objects
// or the map name. Return the snapshot's stable reference for store selectors.
export function tornadoSite(map: MapSnapshot | null): TornadoSite {
  return map?.tornado_route ?? (map?.map_id === "harbor_loop" && map.land_tornado === true);
}

function passage(site: TornadoSite, seconds: number) {
  if (!site) return null;
  const age = ((seconds % weatherSchedule) + weatherSchedule) % weatherSchedule - path.startSeconds;
  const crossing = age - path.leadSeconds;
  if (age < 0 || crossing >= path.crossingSeconds + path.liftSeconds) return null;
  const fraction = Math.max(0, Math.min(1, crossing / path.crossingSeconds));
  const { from, to, y } = site === true ? harbor : site;
  const x = from[0] + (to[0] - from[0]) * fraction;
  const z = from[1] + (to[1] - from[1]) * fraction;
  const contact = smooth(0, 3, crossing) * (1 - smooth(path.crossingSeconds - 3, path.crossingSeconds, crossing));
  return { x, y, z, age, contact };
}

export const tornadoWindRadius = path.radius;
export function tornadoMapTrack(site: TornadoSite) {
  return site === true ? harbor : site || null;
}

// Only the map overlay updates as the contact moves. Use the same clock and
// endpoints as the funnel. Remove the hazard when ground contact ends.
export function tornadoMapFraction(site: TornadoSite, seconds: number) {
  const p = passage(site, seconds);
  if (!p || p.age >= path.leadSeconds + path.crossingSeconds) return null;
  return Math.floor(Math.max(0, p.age - path.leadSeconds) * 10) / (10 * path.crossingSeconds);
}

function strengthAt(age: number) {
  const end = path.leadSeconds + path.crossingSeconds;
  return smooth(0, path.leadSeconds, age) * (1 - smooth(end, end + path.liftSeconds, age));
}

export function tornadoAt(site: TornadoSite, seconds: number) {
  const event = passage(site, seconds);
  if (!event) return null;
  const wetness = roadWetness(seconds, event.x, event.z);
  return { ...event, strength: strengthAt(event.age), wetness };
}

/** Nearby drivers see a countdown during approach, then zero until lift-off. */
export function tornadoCountdown(site: TornadoSite, seconds: number, x: number, y: number, z: number) {
  const event = passage(site, seconds);
  if (!event || event.age >= path.leadSeconds + path.crossingSeconds) return null;
  if (Math.abs(event.y - y) > 3 || Math.hypot(event.x - x, event.y - y, event.z - z) > 220) return null;
  return Math.max(0, Math.ceil(path.leadSeconds - event.age));
}

/** Local air seen by rain, spray and the listener. Match the ground wind in
 * weather.rs without changing precipitation, sea state or the wider front. */
export function surfaceWeatherAt(site: TornadoSite, seconds: number, x: number, z: number, y?: number, map?: MapSnapshot | null) {
  const field = reliefFor(map);
  const base = weatherAt(seconds, x, z);
  const factor = field && y !== undefined ? Math.min(20 / Math.max(.01, base.windMps),
    field.exposure(x, y, z, base.windX, base.windZ)) : 1;
  const basin = field && y !== undefined && base.fog > 0 ? field.basin(x,y,z) : 0;
  const w = { ...base, windX: base.windX * factor, windZ: base.windZ * factor,
    windMps: base.windMps * factor, ...(basin ? { basin } : {}) };
  const event = passage(site, seconds);
  if (!event?.contact || (y !== undefined && Math.abs(y - event.y) > 3)) return w;
  const dx = x - event.x, dz = z - event.z;
  const r = Math.hypot(dx, dz);
  if (r >= path.radius) return w;
  const weight = event.contact * (1 - smooth(path.radius * .5, path.radius, r));
  const speed = path.windMps / Math.max(2, r);
  const windX = w.windX + weight * (-dz * speed - w.windX);
  const windZ = w.windZ + weight * (dx * speed - w.windZ);
  return { ...w, windX, windZ, windMps: Math.hypot(windX, windZ) };
}

/** The moving column can be heard from the road before it reaches the sand.
 * This changes the existing filtered wind voice, never the force footprint. */
export function tornadoSound(site: TornadoSite, seconds: number, x: number, z: number, y?: number) {
  const event = passage(site, seconds);
  if (!event) return 0;
  const level = .55 * strengthAt(event.age) + .45 * event.contact;
  return level * (1 - smooth(20, 230, Math.hypot(x - event.x, (y ?? event.y) - event.y, z - event.z)));
}
