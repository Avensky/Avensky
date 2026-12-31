import { loopDistricts } from "./bayLoopStops.mjs";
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

export type DevelopmentPoint = CityPoint & { id: string; label: string };
const southIds = ["exit-5a-inside","exit-5a-outside","palm-signal","palm-east"];

const northIds = ["palm-north-left","palm-north-straight","palm-underpass","palm-west"];

// Whitelist the server-probed destination envelopes. Keep the original
// pin numbers stable when the new signed intersection is admitted.
const streetBounds:Record<string,[number,number,number,number]>={
  "saturn-south":[6509,6519,14769,14780],
  "palm-flyover":[6735,6745,14669,14676],
  "palm-merge":[7091,7104,14406,14418],
};

// Only display the server-owned sites from this signed-in installation.
// Marker positions are for drawing. Travel sends only the selected name.
export function installedTeleports(map: MapSnapshot, data: Record<string,unknown>, pin: string | undefined, origin: string): DevelopmentPoint[] {
  const world = map.combat_world_id, revision = map.map_revision;
  if (origin !== "https://staging.avensky.com" || world == null || !revision || map.map_id !== "binational_practice") return [];
  const native = data.native as Record<string,unknown> | undefined;
  if (native?.exit_5a !== true || native.palm_crossing !== 1 || !Array.isArray(native.palm_teleports) ||
      selectSurfacePin(pin, data, world, revision) !== "0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af") return [];
  const developmentIds = native.palm_north===1 && native.palm_avenue===2 ? [...southIds,...northIds] : southIds;
  if(native.palm_streets===1) {
    if(native.palm_west!==1 || developmentIds===southIds) return [];
    developmentIds.push(...Object.keys(streetBounds));
  }
  const sites = new Map<string,DevelopmentPoint>();
  for (const site of native.palm_teleports) {
    if (!site || !developmentIds.includes(site.id) || sites.has(site.id) ||
        !Number.isFinite(site.x) || !Number.isFinite(site.z) ||
        typeof site.label!=="string" || !site.label.trim() || site.label.length>72) return [];
    const [w,e,n,s]=streetBounds[site.id] ?? (northIds.includes(site.id)
      ? [7050,7238,14647,14740] : [6800,7100,14000,14720]);
    if(site.x<w || site.x>e || site.z<n || site.z>s) return [];
    sites.set(site.id, {id:site.id, label:site.label, x:site.x, z:site.z});
  }
  return sites.size === developmentIds.length ? developmentIds.map(id => sites.get(id)!) : [];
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

// Keep the observed pavement separate from the suggested landmark order.
// A scanline contains no lane direction, elevation or junction connectivity.
export type BayDistrict = CityMark & { reverse?: string; dx: number; dy: number; pavement: string };

function collectBayDistricts() {
  const found = loopDistricts.map(() => ({ distance: Infinity, x: 0, z: 0, pavement: "" }));
  return {
    span(x: number, z: number, length: number, step: number) {
      for (let i = 0; i < loopDistricts.length; ++i) {
        const center = loopDistricts[i], mark = found[i];
        if (Math.abs(z - center.z) > 600 || x > center.x + 600 || x + length < center.x - 600) continue;
        // Pick a real cell centre. Tint only the local part of this same
        // server-supplied run, keeping gaps between disjoint spans intact.
        const at = Math.max(x, Math.min(x + length - step, Math.floor(center.x / step) * step)) + step / 2;
        const distance = Math.hypot(at - center.x, z - center.z);
        if (distance > 600) continue;
        if (distance < mark.distance) { mark.x = at; mark.z = z; mark.distance = distance; }
        const left = Math.max(x, Math.floor((center.x - 600) / step) * step);
        const right = Math.min(x + length, Math.ceil((center.x + 600) / step) * step);
        mark.pavement += "M" + left + " " + z + "h" + (right - left);
      }
    },
    finish(): BayDistrict[] | undefined {
      if (found.some(mark => !mark.pavement)) return;
      return loopDistricts.map((district, i) => ({ ...district, x: found[i].x, z: found[i].z, pavement: found[i].pavement }));
    },
  };
}

export function bayLoopOrder(districts: BayDistrict[], reverse: boolean) {
  if (!reverse || !districts.length) return districts;
  return [districts[0], ...districts.slice(1).reverse()].map(p => ({ ...p, name: p.reverse ?? p.name }));
}

export function bayLoopView(districts: BayDistrict[], aspect: number) {
  const xs = districts.map(p => p.x), zs = districts.map(p => p.z);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...zs), bottom = Math.max(...zs);
  return { x: (left + right) / 2, z: (top + bottom) / 2,
    range: cityFit(right - left + 2500, bottom - top + 2600, aspect) };
}

// Only world-space footprint spans, never a routing graph. Group scanlines
// into stable 1 km strips so the dashboard can cull the rest of the city.
export function decodeCityChart(value: unknown, includeBay = false) {
  if (!Array.isArray(value) || value.length !== 2 || ![2, 4, 8, 16, 32, 64].includes(value[0])) return null;
  const [step, spans] = value as [number, unknown];
  if (typeof spans !== "string" || spans.length > 512 * 1024 || !spans.endsWith(";")) return null;
  const paths = new Map<number, string[]>();
  const bay = includeBay ? collectBayDistricts() : undefined;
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
    bay?.span(x, z + step / 2, dx, step);
  }
  return {
    x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
    width: maxX - minX, depth: maxZ - minZ,
    bay: bay?.finish(),
    range: Math.max(600, Math.max(maxX - minX, maxZ - minZ) * 1.12),
    step, strips: [...paths].map(([z, lines]) => ({ z, d: lines.join("") })),
  };
}

// Range is the short side of the SVG viewBox. Fit the installed road bounds
// to the real viewport so a portrait map can use its extra height.
export function cityFit(width: number, depth: number, aspect: number) {
  return Math.max(600, 1.12 * Math.max(width / Math.max(1, aspect), depth * Math.min(1, aspect)));
}

export function cityScale(metresPerPixel: number, viewportWidth: number, mile: boolean) {
  const target = Math.min(144, viewportWidth * .3) * metresPerPixel;
  const [unit, metres] = mile
    ? target >= 402.336 ? ["mi", 1609.344] as const : ["ft", .3048] as const
    : target >= 1000 ? ["km", 1000] as const : ["m", 1] as const;
  const power = 10 ** Math.floor(Math.log10(target / metres));
  const step = [5, 2.5, 2, 1].find(n => n * power * metres <= target) ?? 1;
  const length = Number((power * step).toPrecision(3));
  return { label: length + " " + unit, pixels: length * metres / metresPerPixel };
}

export function admittedCityChart(data: Record<string, unknown>, world: number, revision: string) {
  const native = data.native as Record<string, unknown> | undefined;
  if (data.world_id !== world || data.map_revision !== revision || data.map !== "binational_practice" ||
    native?.source !== "regional_mixed" || native.halted !== false) return null;
  const bay = revision === loganRevision && data.main_world_id === world &&
    typeof data.profile_id === "string" && data.profile_id.length > 0;
  return decodeCityChart(data.road_overview, bay);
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

// Labels are geographic context for the reviewed footprint, never extra
// drivable lines or invented navigation targets. The northern connector only
// reaches the edge of Downtown. Keep unrelated maps out of this coordinate frame.
export const loganRevision = "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87";

export function bayView(aspect: number) {
  return { x: 1260, z: 1780, range: cityFit(5300, 4400, aspect) };
}

export function departureName(start: CityPoint, homes: CityMark[]) {
  const at = (x: number, z: number) => Math.hypot(x - start.x, z - start.z) < 45;
  const home = homes.find(h => at(h.x, h.z));
  if (home) return home.name;
  if (at(2540, 10490)) return "Silver Strand";
  if (at(-6380, -2298)) return "Point Loma";
  return "";
}

type MapLabel = CityMark & { dx: number; dy: number };
const bayLabels: MapLabel[] = [
  { name: "Coronado Bridge", x: 1006, z: 2775, dx: -13, dy: 19 },
  { name: "I-5", x: 3250, z: 2395, dx: 17, dy: 12 },
  { name: "Downtown edge", x: -326, z: 650, dx: -12, dy: -9 },
  { name: "Silver Strand", x: 1590, z: 8000, dx: -12, dy: 0 },
  { name: "Palm Ave", x: 5650, z: 14645, dx: -12, dy: -31 },
  { name: "I-5", x: 6545, z: 10485, dx: -12, dy: 0 },
  { name: "I-5", x: 5500, z: 7205, dx: -12, dy: -6 },
];

const palmLabels: MapLabel[] = [
  {name:"Saturn Blvd",x:6541,z:14853,dx:12,dy:26},
  {name:"Southland Plaza",x:6549,z:14466,dx:12,dy:-12},
  {name:"Donax Ave",x:5660,z:14824,dx:-12,dy:21},
  {name:"Thermal Ave",x:6150,z:15032,dx:12,dy:-11},
  {name:"13th St",x:5353,z:15020,dx:12,dy:-11},
  {name:"11th St",x:4894,z:15022,dx:12,dy:-11},
  {name:"9th St",x:4547,z:14815,dx:-12,dy:22},
  {name:"16th St",x:5934,z:14771,dx:-12,dy:24},
  {name:"Imperial Beach Blvd",x:5349,z:15446,dx:-12,dy:25},
  {name:"Coronado Ave",x:6268,z:15441,dx:-12,dy:25},
  {name:"Green Bay St",x:6977.22,z:15474.94,dx:12,dy:24},
  {name:"Nestor Way",x:7253.54,z:15474.17,dx:12,dy:24},
  {name:"Exit 5B · Main St",x:6974,z:13468,dx:16,dy:-9},
];

// Offset the label from its surveyed anchor in CSS pixels. Try opposite
// sides and nearby rows on narrow screens, reserving the actual start,
// both house names and the driver's arrow first.
export function districtLabels(
  revision: string, center: CityPoint, width: number, height: number, unit: number,
  homes: CityMark[], start: CityPoint, driver: CityPoint | null, grid?: CityPoint, palm=false,
) {
  if (revision !== loganRevision || !(unit > 0) || width < 130 || height < 85) return [];
  const x = (p: CityPoint) => width / 2 + (p.x - center.x) / unit;
  const y = (p: CityPoint) => height / 2 + (p.z - center.z) / unit;
  const busy = homes.map(h => [x(h) - 43, y(h) - 25, x(h) + 43, y(h) + 8]);
  busy.push([x(start) - 22, y(start) - 9, x(start) + 22, y(start) + 26]);
  if (driver) busy.push([x(driver) - 12, y(driver) - 12, x(driver) + 12, y(driver) + 12]);
  const labels: MapLabel[] = [];
  const source = grid ? [...bayLabels, { ...grid, name: "Point Loma", dx: 12, dy: -13 }] : bayLabels;
  for (const p of palm && unit<=5 ? [...source,...palmLabels] : source) {
    if (x(p) < 0 || y(p) < 0 || x(p) > width || y(p) > height) continue;
    if (labels.some(l => l.name === p.name && Math.hypot(x(p)-x(l), y(p)-y(l)) < 155)) continue;
    const length = p.name.length * 7.5 + 4;
    for (const [dx,dy] of [[p.dx,p.dy],[-p.dx,p.dy],[14,34],[-14,34],[14,-35],[-14,-35],[14,56],[-14,56]]) {
      const left = x(p) + dx - (dx < 0 ? length : 0), top = y(p) + dy - 10;
      const right = left + length, bottom = top + 20;
      if (left < 3 || right > width-3 || top < 3 || bottom > height-3) continue;
      if (busy.some(([a,b,c,d]) => left < c && right > a && top < d && bottom > b)) continue;
      busy.push([left, top, right, bottom]);
      labels.push({ ...p, dx, dy });
      break;
    }
  }
  return labels;
}
