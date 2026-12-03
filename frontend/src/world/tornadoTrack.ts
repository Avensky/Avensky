import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import type { MapSnapshot } from "../store/world/worldStore.ts";
import { roadWetness, smooth, weatherAt, weatherSchedule } from "./weather.ts";

const path = cycle.tornado;

// The server validates the installed strip and owns the wind. Editor copies
// may retain the Harbor ID, so the name alone cannot enable a funnel.
export function tornadoSite(map: MapSnapshot | null) {
  return map?.map_id === "harbor_loop" && map.land_tornado === true;
}

function passage(seconds: number) {
  const age = ((seconds % weatherSchedule) + weatherSchedule) % weatherSchedule - path.startSeconds;
  const crossing = age - path.leadSeconds;
  if (age < 0 || crossing >= path.crossingSeconds + path.liftSeconds) return null;
  const fraction = Math.max(0, Math.min(1, crossing / path.crossingSeconds));
  const x = path.fromX + (path.toX - path.fromX) * fraction;
  const contact = smooth(0, 3, crossing) * (1 - smooth(path.crossingSeconds - 3, path.crossingSeconds, crossing));
  return { x, z: path.z, age, contact };
}

export function tornadoAt(site: boolean, seconds: number) {
  const event = site && passage(seconds);
  if (!event) return null;
  const end = path.leadSeconds + path.crossingSeconds;
  const strength = smooth(0, path.leadSeconds, event.age) * (1 - smooth(end, end + path.liftSeconds, event.age));
  const wetness = roadWetness(seconds, event.x, event.z);
  return { ...event, strength, wetness, y: 0 };
}

/** Local air seen by rain, spray and the listener. Match the ground wind in
 * weather.rs without changing precipitation, sea state or the wider front. */
export function surfaceWeatherAt(site: boolean, seconds: number, x: number, z: number) {
  const w = weatherAt(seconds, x, z);
  if (!site || Math.abs(z - path.z) >= path.radius) return w;
  const event = passage(seconds);
  if (!event?.contact) return w;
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
export function tornadoSound(site: boolean, seconds: number, x: number, z: number) {
  const event = tornadoAt(site, seconds);
  if (!event) return 0;
  const level = .55 * event.strength + .45 * event.contact;
  return level * (1 - smooth(20, 230, Math.hypot(x - event.x, z - event.z)));
}
