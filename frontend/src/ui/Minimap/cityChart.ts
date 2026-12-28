import { selectSurfacePin } from "../../world/regionalSurface.ts";
import type { MapSnapshot } from "../../store/world/worldStore";

export type CityPoint = { x: number; z: number };
export type CityMark = CityPoint & { name: string };
export const cityFreeDrive = (id: string | undefined, match: boolean) => id === "binational_practice" && !match;

export function residentialPins(map: MapSnapshot): CityMark[] {
  const anchor = map.layout?.kind === "fixed_grid" ? map.layout.origin : undefined;
  const dx = anchor ? anchor[0] * map.cell[0] : 0;
  const dz = anchor ? anchor[1] * map.cell[1] : 0;
  return (map.authored_layout?.objects ?? []).flatMap(item => {
    const name = item.id === "residence-logan-home-bay" ? "Barrio Logan" :
      item.id === "residence-imperial-beach-bay" ? "Imperial Beach" : null;
    return name ? [{ name, x: item.position[0] + dx, z: item.position[2] + dz }] : [];
  });
}

export type CityStop = CityMark & { placeId: string; fuel: boolean };

// The roadside reference names come from the layout. Only the admitted
// native room knows which ones have usable pavement. Its positions already
// include the map origin and may differ from the original marker positions.
export function installedStops(map: MapSnapshot, data: Record<string, unknown>, surfacePin: string | undefined): CityStop[] {
  const world = map.combat_world_id, revision = map.map_revision;
  if (world == null || !revision || map.map_id !== "binational_practice") return [];
  const native = data.native as Record<string, unknown> | undefined;
  const surface = selectSurfacePin(surfacePin, data, world, revision);
  if (!surface || !native || data.main_world_id !== world || typeof data.profile_id !== "string" || !data.profile_id) return [];
  const stops: CityStop[] = [];
  const grid = native.point_loma_start;
  if (surface === "0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af" &&
      Array.isArray(grid) && grid.length === 2 && grid.every(Number.isFinite)) {
    stops.push({ placeId: "point-loma-start", name: "Point Loma start", x: grid[0], z: grid[1], fuel: true });
  }
  if (!Array.isArray(native.civic_stops)) return stops;
  const names = new Map<string, string>();
  for (const item of map.authored_layout?.objects ?? []) {
    if (item.solid !== false || !/^civic-.+-frontage$/.test(item.id) || typeof item.name !== "string") continue;
    const name = item.name.replace(/\s*·\s*street reference\s*$/i, "").trim();
    if (name) names.set(item.id, name);
  }
  for (const stop of native.civic_stops) {
    const name = names.get(stop?.id);
    if (!name || !Number.isFinite(stop.x) || !Number.isFinite(stop.z)) continue;
    stops.push({ placeId: stop.id, name, x: stop.x, z: stop.z, fuel: stop.id.endsWith("-fuel-frontage") });
    names.delete(stop.id);
  }
  return stops;
}

export function closestStops(stops: CityStop[], from: CityPoint) {
  const distance = (stop: CityStop) => Math.hypot(stop.x - from.x, stop.z - from.z);
  return [...stops].sort((a,b) => distance(a) - distance(b));
}

// Only world-space footprint spans, never a routing graph. Group scanlines
// into stable 1 km strips so the dashboard can cull the rest of the city.
export function decodeCityChart(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2 || ![2, 4, 8, 16, 32, 64].includes(value[0])) return null;
  const [step, spans] = value as [number, unknown];
  if (typeof spans !== "string" || spans.length > 512 * 1024 || !spans.endsWith(";")) return null;
  const paths = new Map<number, string[]>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const run of spans.slice(0, -1).split(";")) {
    if (!/^-?\d{1,7},-?\d{1,7},[1-9]\d{0,6}$/.test(run)) return null;
    const [row, start, length] = run.split(",").map(Number);
    const x = start * step, z = row * step, dx = length * step;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x + dx);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z + step);
    const key = Math.floor(z / 1000) * 1000;
    const path = paths.get(key) ?? [];
    path.push("M" + x + " " + (z + step / 2) + "h" + dx);
    paths.set(key, path);
  }
  return {
    x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
    range: Math.max(600, Math.max(maxX - minX, maxZ - minZ) * 1.12),
    step, strips: [...paths].map(([z, lines]) => ({ z, d: lines.join("") })),
  };
}

export function admittedCityChart(data: Record<string, unknown>, world: number, revision: string) {
  const native = data.native as Record<string, unknown> | undefined;
  if (data.world_id !== world || data.map_revision !== revision || data.map !== "binational_practice" ||
    native?.source !== "regional_mixed" || native.halted !== false) return null;
  return decodeCityChart(data.road_overview);
}

export function relativePosition(from: CityPoint, to: CityPoint, mile: boolean) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const direction = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][(Math.round(Math.atan2(dx, -dz) * 4 / Math.PI) + 8) % 8];
  const distance = Math.hypot(dx, dz);
  if (distance < 10) return "Here";
  const units = mile ? distance > 300 ? (distance / 1609.344).toFixed(1) + " mi" : Math.round(distance * 3.28084) + " ft"
    : distance > 999 ? (distance / 1000).toFixed(1) + " km" : Math.round(distance) + " m";
  return units + " " + direction;
}
