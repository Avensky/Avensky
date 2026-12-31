import type { MapSnapshot } from "../store/world/worldStore.ts";
import { waterSurfaceAt } from "../worldBuilder/generation/waterRegions.ts";
import { cycloneTrack } from "./weather.ts";

// The offshore funnel follows a short arc through the southwest eyewall.
// Keep its spray at least 40 m from the liner and anything added in the editor.
export function waterspoutSite(map: MapSnapshot | null) {
  if (map?.map_id !== "harbor_loop" || !map.authored_layout) return null;
  const { objects } = map.authored_layout;
  const water = objects.filter(o => o.piece === "coastal-water-visual");
  if (!water.length) return null;
  const solids = objects.filter(o => o.solid).map(({ position, size }) => ({
    x: position[0], z: position[2], top: position[1] + size[1],
    radius: 40 + Math.hypot(size[0], size[2]) / 2,
  }));
  return { water, solids };
}

export function waterspoutAt(site: ReturnType<typeof waterspoutSite>, seconds: number) {
  if (!site) return null;
  const track = cycloneTrack(seconds);
  const age = track.elapsed + 37;
  if (age <= 0 || age >= 29.5 || !track.life) return null;
  const angle = 3.91 + age * .011;
  const x = track.x + 240 * Math.cos(angle), z = track.z + 240 * Math.sin(angle);
  const y = waterSurfaceAt(site.water, x, z, seconds);
  if (y === null || site.solids.some(o => o.top >= y && Math.abs(o.x - x) < o.radius
      && (o.x - x) ** 2 + (o.z - z) ** 2 < o.radius ** 2)) return null;
  const u = Math.min(1, age / 9, (29.5 - age) / 4.5);
  return { x, y, z, age, strength: track.life * u * u * (3 - 2 * u) };
}
