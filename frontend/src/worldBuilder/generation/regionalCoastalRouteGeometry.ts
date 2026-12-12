import { type LanePoint, buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { lanePath, locateLane } from "../../navigation/lanes/laneRoute.ts";
import { laneObstacles } from "../../navigation/lanes/laneObstacles.ts";
import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { parseMapDocument, type MapDocument } from "../document/mapDocument.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { modelAsset, newModel } from "../models/modelCatalog.ts";
import { newRoad, roadAsset } from "../roads/roadCatalog.ts";
import { colliderBox } from "./excavation.ts";
import { guardrailRun } from "./harborPieces.ts";
import { clipFootprint } from "./terrainCuts.ts";
export { coastalHabitatForObject, coastalHabitatSectorId } from "./regionalCoastalHabitats.ts";
export type { CoastalHabitat } from "./regionalCoastalHabitats.ts";

/** Authored local coordinates, not a survey or a second installed world. */
export const COASTAL_ROUTE_WORLD_ID = "avensky-u4-coastal-route-pilot";
export const COASTAL_ROUTE_WIDTH_M = 8.5;
export const COASTAL_SEA_LEVEL_M = 0;
export const COASTAL_MARSH_WATER_LEVEL_M = 1.15;
export const COASTAL_ROUTE_SECTORS = [
  { id: "u4-coastal-harbor", bounds: [-384, -320, -128, 320] as [number, number, number, number] },
  { id: "u4-coastal-bluffs", bounds: [-128, -320, 128, 320] as [number, number, number, number] },
  { id: "u4-coastal-hillside", bounds: [128, -320, 384, 320] as [number, number, number, number] },
];
export const COASTAL_ROUTE_ROAD_IDS = ["u4-coastal-road-harbor", "u4-coastal-road-harbor-grade",
  "u4-coastal-road-bluffs", "u4-coastal-road-hillside-grade", "u4-coastal-road-hillside"];
export const COASTAL_ROUTE_LIMITS = { joinM: .02, landJoinM: .02, waterJoinM: .001, gradePercent: 8, clearanceM: 6 };
export const coastalRouteViews = [
  { id: "harbor-from-hillside", name: "Harbor from the hillside", position: [180, 70, -75] as V3, target: [-220, 8, 30] as V3 },
  { id: "shoreline-review-camera", name: "Shoreline review camera", position: [180, 45, 220] as V3, target: [-70, 12, -10] as V3 },
  { id: "airborne-corridor-review", name: "Airborne corridor review camera", position: [0, 360, 400] as V3, target: [0, 12, 0] as V3 },
  { id: "coastal-road-eye", name: "Low coastal driving view", position: [-88.12276, 8.272455, -24.05485] as V3, target: [-8.92448, 8.19252, -2.31984] as V3 },
  { id: "marsh-and-rest-stop", name: "Beach rest stop overview", position: [91, 10, 45] as V3, target: [36, 6, -52] as V3 },
  { id: "marsh-channel-eye", name: "Marsh reeds and shallow channel", position: [-72, 4.2, -88] as V3, target: [32, 1.35, -38] as V3 },
];

const laneOffset = COASTAL_ROUTE_WIDTH_M * .24;
const smooth = (t: number) => t * t * (3 - 2 * t);
function sourcePoint(x: number): V3 {
  const t = Math.max(0, Math.min(1, (x + 224) / 448)), bend = smooth(t);
  const wave = Math.sin(Math.PI * t) ** 2;
  return [x, 5 + 2 * bend + 1.25 * wave, -40 + 80 * bend + 9 * Math.sin(4 * Math.PI * t) * wave];
}
const stations = Array.from({ length: 57 }, (_, i) => -224 + i * 8);
export const regionalCoastalRouteWaypoints: V3[] = [-320, -304, -272, ...stations, 272, 304, 320].map(sourcePoint);
const point = ([x, y, z]: V3): LanePoint => ({ x, y, z });
const vector = ({ x, y, z }: LanePoint): V3 => [x, y, z];
const midpoint = (a: V3, b: V3): V3 => a.map((n, i) => (n + b[i]) / 2) as V3;

function worldPoint(object: LayoutObject, [x, y, z]: V3): V3 {
  const a = object.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [object.position[0] + c * x * object.size[0] + s * z * object.size[2],
    object.position[1] + y * object.size[1], object.position[2] - s * x * object.size[0] + c * z * object.size[2]];
}

function ribbonRows(): V3[][] {
  return stations.map((x, i) => {
    const center = sourcePoint(x);
    // Flat end tangents fit the measured catalog edge exactly. Shared interior
    // rows are generated once before splitting the three physical ribbons.
    const before = i ? sourcePoint(stations[i - 1]) : [x - 8, center[1], center[2]];
    const after = i < stations.length - 1 ? sourcePoint(stations[i + 1]) : [x + 8, center[1], center[2]];
    const incoming = Math.hypot(x - before[0], center[2] - before[2]);
    const outgoing = Math.hypot(after[0] - x, after[2] - center[2]);
    const ux = (x - before[0]) / incoming, uz = (center[2] - before[2]) / incoming;
    const vx = (after[0] - x) / outgoing, vz = (after[2] - center[2]) / outgoing;
    const edge = (sign: number): V3 => {
      if (i === 0 || i === stations.length - 1) return [x, center[1], center[2] + sign * COASTAL_ROUTE_WIDTH_M / 2];
      const scale = sign * COASTAL_ROUTE_WIDTH_M / 2 / (1 + ux * vx + uz * vz);
      return [x - scale * (uz + vz), center[1], center[2] + scale * (ux + vx)];
    };
    return [edge(1), edge(-1)];
  });
}

function measuredRoad(id: string, x: number, y: number, z: number): LayoutObject {
  const asset = roadAsset("road_narrow")!, settings = newRoad(asset);
  return { id, name: "Measured coastal approach", piece: "glb-road_narrow", position: [x, y, z],
    size: [COASTAL_ROUTE_WIDTH_M * asset.size[0] / (asset.surface.max[0] - asset.surface.min[0]),
      asset.size[1], 96 * asset.size[2] / (asset.surface.max[2] - asset.surface.min[2])],
    yaw: 90, color: "#505457", locked: false, solid: true, parts: [],
    road: { ...settings, lod: 0, variant: { ...settings.variant, flow: "two-way" } } };
}

const sampleXs = (a: number, b: number, step = 8) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const marshWeight = (x: number) => 1 - smooth(clamp((Math.abs(x) - 96) / 32));
const beachWeight = (x: number) => Math.max(...[[-168, 40], [112, 48]].map(([center, radius]) =>
  Math.abs(x - center) < radius ? .5 + .5 * Math.cos(Math.PI * (x - center) / radius) : 0));
const FIELD_OFFSETS = [-100, -82, -66, -60, -56, -48, -44, -30, -24];

function fieldRow(x: number): V3[] {
  const [, y, z] = sourcePoint(x), wet = marshWeight(x), settlement = smooth(clamp((Math.abs(x) - 192) / 32));
  const dry = [y + 6, y + 3, y + 2, y + 1, y + .6, y + .6, y + .5, y + .1, y - .2];
  const low = [3, 1.7, 1.45, 1.3, .55, .55, 1.3, 1.8, 2.2];
  return FIELD_OFFSETS.map((offset, i) => [x,
    mix(i < 2 ? dry[i] : mix(dry[i], y - .2, settlement), low[i], wet), z + offset]);
}

function shoulderRow(x: number): V3[] {
  const [, y, z] = sourcePoint(x), field = fieldRow(x);
  return [field.at(-1)!, [x, y - .2, z - 12], [x, y - .2, z + 8]];
}

/** The coast is stepped physical rock or sand, with a real zero-elevation
 * shoreline. Ocean rectangles sit below the positive ground and seabed. */
function shoreRow(x: number): V3[] {
  const [, y, z] = sourcePoint(x), beach = beachWeight(x);
  const rim = Math.max(12 + 2.2 * Math.sin(x / 27) + 1.4 * Math.sin(x / 13) + 18 * beach,
    48 * smooth(clamp((Math.abs(x) - 304) / 16)));
  const offsets = [8, rim, rim + mix(.8, 7, beach), rim + mix(1.9, 10, beach),
    rim + mix(2.5, 20, beach), rim + mix(4.3, 30, beach), rim + mix(5.1, 36, beach), rim + mix(10, 44, beach)];
  const heights = [y - .2, y - .22, mix(y - 1.25, 2, beach), mix(y - 1.55, 1.5, beach),
    mix(y - 3.7, 1.15, beach), mix(y - 4, .65, beach), mix(-.4, -.15, beach), -1.5];
  return [...offsets.map((offset, i): V3 => [x, heights[i], z + offset]), [x, -12, 320]];
}

function pairedRows(path: V3[], width: number): V3[][] {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const edge = (side: number): V3 => [p[0] - side * (b[2] - a[2]) * width / (2 * length), p[1], p[2] + side * (b[0] - a[0]) * width / (2 * length)];
    return [edge(1), edge(-1)];
  });
}
const REST_STOPS = [
  { id: "u4-coastal-rest-west", center: -168, beachId: "u4-coastal-dune-west" },
  { id: "u4-coastal-rest-east", center: 112, beachId: "u4-coastal-dune-east" },
];
function restStopPath(center: number, rows = ribbonRows()): V3[] {
  return sampleXs(center - 32, center + 32).map(x => {
    const [right, left] = rows[stations.indexOf(x)], p = midpoint(right, left);
    const width = Math.hypot(right[0] - left[0], right[2] - left[2]);
    const offset = laneOffset + 8 * Math.sin(Math.PI * (x - center + 32) / 64) ** 2;
    return [p[0] + (right[0] - left[0]) * offset / width, p[1], p[2] + (right[2] - left[2]) * offset / width];
  });
}

/** Every road, cliff, beach, wetland bed and ridge is an editable physical mesh.
 * Habitat surfaces meet at shared edges; there are no coplanar scenery sheets. */
export function regionalCoastalRouteFixture(mapId = "road_precision"): MapDocument {
  const rows = ribbonRows(), objects: LayoutObject[] = [];
  for (const [i, sector] of COASTAL_ROUTE_SECTORS.entries()) {
    const [x0, , x1] = sector.bounds, suffix = ["harbor", "bluffs", "hillside"][i], xs = sampleXs(x0, x1);
    const outcrop = (x: number) => {
      const strength = Math.max(...[[-316, 52], [-160, 66], [32, 58], [240, 62]].map(([center, radius]) =>
        Math.abs(x - center) < radius ? (.5 + .5 * Math.cos(Math.PI * (x - center) / radius)) ** 1.3 : 0));
      const offset = -164 + 14 * Math.sin(x / 61) + 7 * Math.sin(x / 23), run = mix(34, 12, strength);
      const toe = 9 + 2.5 * Math.sin(x / 37) ** 2, top = toe + 1.2 + strength * (22 + 6 * Math.sin(x / 39) ** 2);
      return { strength, offset, run, toe, top };
    };
    const ridge = (x: number): V3[] => {
      const [, , z] = sourcePoint(x), rock = outcrop(x);
      return [[x, 24 + 13 * Math.sin(x / 107) ** 2, -320],
        [x, 58 + 24 * Math.sin((x + 80) / 78) ** 2 + 12 * Math.sin(x / 31) ** 2, -270 + 9 * Math.sin(x / 47)],
        [x, rock.top + 7 + 9 * rock.strength, z + rock.offset - 22], [x, rock.top, z + rock.offset]];
    };
    objects.push(terrainPatch(`u4-coastal-inland-${suffix}`, `${suffix} broken inland ridge`, xs.map(ridge), "#6b7957", "terrain-grid", "grass"));
    const rockRows = xs.map(x => {
      const rock = outcrop(x), z = sourcePoint(x)[2];
      return [[0, 0], [.24, .14], [.48, .32], [.8, .86], [1, 1]].map(([along, down]): V3 =>
        [x, mix(rock.top, rock.toe, down), z + rock.offset + along * rock.run]);
    });
    objects.push(terrainPatch(`u4-coastal-inland-rock-${suffix}-upper`, "Eroded inland rock ledge", rockRows.map(row => row.slice(0, 3)), "#918b78", "terrain-grid", "dirt"));
    objects.push(terrainPatch(`u4-coastal-inland-rock-${suffix}-lower`, "Inland cliff face", rockRows.map(row => row.slice(2)), "#777868", "terrain-grid", "dirt"));
    objects.push(terrainPatch(`u4-coastal-inland-toe-${suffix}`, "Grassy foot of inland cliffs", xs.map(x => {
      const rock = outcrop(x), z = sourcePoint(x)[2], foot: V3 = [x, rock.toe, z + rock.offset + rock.run], field = fieldRow(x)[0];
      return [foot, [x, mix(rock.toe, field[1], .65), (foot[2] + field[2]) / 2], field] as V3[];
    }), "#6c8053", "terrain-grid", "grass"));
    objects.push(terrainPatch(i === 1 ? "u4-coastal-marsh-field" : `u4-coastal-field-${suffix}`,
      i === 1 ? "Shallow marsh field and winding channel" : `${suffix} coastal field`, xs.map(fieldRow), i === 1 ? "#677855" : "#78865b", "terrain-grid", "grass"));
    objects.push(terrainPatch(`u4-coastal-land-${suffix}`, `${suffix} road embankment`, xs.map(shoulderRow), "#7b885e", "terrain-grid", "grass"));
    objects.push(colliderBox(`u4-coastal-water-${suffix}`, "coastal-water-visual",
      [(x0 + x1) / 2, -2, 112], [x1 - x0, 2, 416], "#3f8190", 0, false));
  }
  for (const [suffix, x0, x1] of [["harbor", -384, -208], ["bluffs", -128, 64], ["hillside", 160, 384]] as const) {
    const coast = sampleXs(x0, x1).map(shoreRow);
    for (const [id, from, to, color] of [["", 0, 3, "#9b927b"], ["-stratum", 2, 5, "#77796d"], ["-toe", 4, 7, "#aaa28c"]] as const)
      objects.push(terrainPatch(`u4-coastal-cliff-${suffix}${id}`, "Layered coastal rock", coast.map(row => row.slice(from, to)), color, "terrain-grid", "dirt"));
    objects.push(terrainPatch(`u4-coastal-seabed-${suffix}`, "Rocky seabed", coast.map(row => row.slice(6)), "#666c63", "terrain-grid", "sand"));
  }
  for (const [suffix, x0, x1] of [["west", -208, -128], ["east", 64, 160]] as const)
    objects.push(terrainPatch(`u4-coastal-dune-${suffix}`, `${suffix} sheltered sand cove`, sampleXs(x0, x1).map(shoreRow), "#c8b98d", "terrain-grid", "sand"));
  for (const x of sampleXs(-96, 88)) {
    const z0 = sourcePoint(x)[2] - 56, z1 = sourcePoint(x + 8)[2] - 48;
    const low = Math.min(z0, z1, sourcePoint(x + 8)[2] - 56), high = Math.max(z0, z1, sourcePoint(x)[2] - 48);
    objects.push(colliderBox(`u4-coastal-marsh-water-${x + 96}`, "coastal-water-visual",
      [x + 4, COASTAL_MARSH_WATER_LEVEL_M - .5, (low + high) / 2], [8, .5, high - low], "#758a73", 0, false));
  }
  objects.push(measuredRoad(COASTAL_ROUTE_ROAD_IDS[0], -272, 5, -40));
  for (const [i, [x0, x1]] of [[-224, -128], [-128, 128], [128, 224]].entries()) {
    const road = terrainPatch(COASTAL_ROUTE_ROAD_IDS[i + 1], "Low winding coastal road", rows.filter(row => {
      const x = (row[0][0] + row[1][0]) / 2;
      return x >= x0 - 1e-8 && x <= x1 + 1e-8;
    }), "#505457", "terrain-grid", "firm");
    road.terrain!.traffic = "two-way"; objects.push(road);
  }
  objects.push(measuredRoad(COASTAL_ROUTE_ROAD_IDS[4], 272, 7, 40));
  for (const stop of REST_STOPS) {
    const bay = terrainPatch(stop.id, "Beach rest stop and connected pull-off", pairedRows(restStopPath(stop.center, rows), 5.5), "#77766d", "terrain-grid", "firm");
    bay.terrain!.traffic = "apron"; objects.push(bay);
  }
  for (let i = 1; i < rows.length; i++) {
    const x = (stations[i - 1] + stations[i]) / 2;
    if (REST_STOPS.some(stop => Math.abs(x - stop.center) < 40)) continue;
    const edge = ([right, left]: V3[]) => {
      const p = midpoint(right, left), w = Math.hypot(right[0] - left[0], right[2] - left[2]);
      return [p[0] + (right[0] - left[0]) * 5.5 / w, p[1] - .2, p[2] + (right[2] - left[2]) * 5.5 / w] as V3;
    };
    const a = edge(rows[i - 1]), b = edge(rows[i]);
    for (const rail of guardrailRun(`u4-coastal-rail-${i}`, a[0], a[2], b[0], b[2], (a[1] + b[1]) / 2, b[1] - a[1])) {
      // v3 supports the same explicit static boxes, without an unregistered
      // breakaway-piece contract or implicit destruction behavior.
      delete rail.destruction; rail.piece = "building"; objects.push(rail);
    }
  }
  for (const side of [-1, 1]) {
    const y = side < 0 ? 5 : 7, suffix = side < 0 ? "harbor" : "hillside";
    const apron = terrainPatch(`u4-coastal-turn-${suffix}`, `${suffix} turning apron`,
      [320, 384].map(x => [0, 64].map(z => [side * x, y, side * z] as V3)), "#65696a", "terrain-grid", "firm");
    apron.terrain!.traffic = "apron"; objects.push(apron);
    const cafe = modelAsset("commercial-cafe-01-3x2")!, x = side * 274, z = side * 40 - 34;
    objects.push(colliderBox(`u4-coastal-cafe-pad-${suffix}`, "building", [x, y - .2, z], [27, .2, 20], "#b0aaa0"));
    objects.push({ id: `u4-coastal-cafe-${suffix}`, name: `${suffix} café`, piece: "prefab-commercial-cafe-01-3x2",
      position: [x, y, z], size: [...cafe.size], yaw: 0, color: "#8290a0", locked: false, solid: true, parts: [], model: newModel(cafe) });
    for (const offset of [-30, 30]) objects.push(colliderBox(`u4-coastal-house-${suffix}-${offset < 0 ? "a" : "b"}`,
      "building", [x + offset, y, z - 6], [16, offset < 0 ? 9 : 14, 14], offset < 0 ? "#ceb89a" : "#d9cfb9"));
  }
  const quayZ = sourcePoint(-274)[2] + 30;
  objects.push(colliderBox("u4-coastal-quay", "building", [-274, -.5, quayZ], [48, 2, 20], "#9b9a8b"));
  objects.push(colliderBox("u4-coastal-harbor-tower", "building", [-288, 1.5, quayZ], [2, 16, 2], "#bfa16b"));
  objects.push(colliderBox("u4-coastal-harbor-boom", "building", [-280, 16, quayZ], [18, 1.2, 2], "#bfa16b"));
  const overlook = restStopPath(112, rows)[4];
  objects.push(colliderBox("u4-coastal-lookout-deck", "building", [overlook[0], overlook[1] + 6.5, overlook[2]], [10, .35, 8], "#a99b7b"));
  for (const side of [-1, 1]) objects.push(colliderBox(`u4-coastal-lookout-pier-${side < 0 ? "inland" : "shore"}`,
    "building", [overlook[0], overlook[1] - .2, overlook[2] + side * 4], [.35, 6.7, .35], "#8b8068"));
  const ground = surfaceQuery(pavementFaces(objects.filter(object => object.id.startsWith("u4-coastal-inland-"))));
  const plot = terrainPatch("u4-coastal-protected-plot", "Reserved inland plot", [160, 184].map(x =>
    [-228, -208].map(z => [x, (ground(x, z)?.y ?? 30) + .025, z] as V3)), "#7f875d", "terrain-grid", "grass");
  plot.locked = true; objects.push(plot);
  const layout = parseLayout({ ...emptyLayout(mapId), title: "U4 low coastal landscape pilot", ground: false,
    repeat: false, objects, spawns: [
      { id: "spawn-u4-coastal-harbor", team: "red", position: [-304, 5, -40 + laneOffset], yaw: 90 },
      { id: "spawn-u4-coastal-hillside", team: "blue", position: [304, 7, 40 - laneOffset], yaw: -90 },
    ] });
  return parseMapDocument({ schema_version: 2, map_id: mapId, sky: "foggy_day",
    coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" }, cell: [800, 672],
    surface: { road_y: 5 }, layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
    visuals: [], roads: [], buildings: [], authored_layout: layout });
}

function routeObjects(map: MapDocument) {
  const objects = (map.authored_layout as WorldLayout).objects;
  const byId = new Map(objects.map(object => [object.id, object]));
  const required = (id: string) => { const object = byId.get(id); if (!object) throw Error(`Coastal route is missing ${id}`); return object; };
  return { objects, required, roads: COASTAL_ROUTE_ROAD_IDS.map(required) };
}

function roadRows(object: LayoutObject): V3[][] {
  if (!object.solid) throw Error("Coastal pavement must be solid");
  if (object.road) {
    const asset = roadAsset(object.road.asset);
    if (!asset || !object.road.collision.surface || object.road.variant.flow !== "two-way") throw Error("Coastal approaches need measured two-way asphalt");
    return [asset.surface.min[2], asset.surface.max[2]].map(z => [asset.surface.min[0], asset.surface.max[0]].map(x =>
      worldPoint(object, [x / asset.size[0], asset.surface.max[1] / asset.size[1], z / asset.size[2]])));
  }
  const grid = object.terrain;
  if (!grid || grid.columns !== 2 || grid.surface !== "firm" || grid.traffic !== "two-way") throw Error("Coastal grades need solid two-way pavement ribbons");
  const rows: V3[][] = [];
  for (let i = 0; i < grid.points.length; i += 2) rows.push(grid.points.slice(i, i + 2).map(p => worldPoint(object, p)));
  return rows;
}

type Face = { points: V3[]; objectId: string };
function pavementFaces(objects: LayoutObject[]): Face[] {
  return objects.flatMap(object => {
    if (!object.solid) return [];
    if (object.road) {
      const asset = roadAsset(object.road.asset)!;
      if (!object.road.collision.surface) return [];
      return asset.colliders.filter(part => part.role === "surface").flatMap(part => {
        const points = part.vertices.map(p => worldPoint(object, p.map((n, i) => n / asset.size[i]) as V3));
        return part.indices.map(triangle => ({ points: triangle.map(i => points[i]), objectId: object.id }));
      });
    }
    if (!object.terrain) return [];
    const vertices = object.terrain.points.map(p => worldPoint(object, p));
    const indices = terrainIndices(object.terrain);
    const faces: Face[] = [];
    for (let i = 0; i < indices.length; i += 3) faces.push({ points: indices.slice(i, i + 3).map(n => vertices[n]), objectId: object.id });
    return faces;
  });
}

function surfaceQuery(faces: Face[]) {
  const cells = new Map<string, Face[]>(), cell = (n: number) => Math.floor(n / 16);
  for (const face of faces) {
    const xs = face.points.map(p => p[0]), zs = face.points.map(p => p[2]);
    for (let x = cell(Math.min(...xs)); x <= cell(Math.max(...xs)); x++)
      for (let z = cell(Math.min(...zs)); z <= cell(Math.max(...zs)); z++) {
        const key = `${x},${z}`, list = cells.get(key) ?? []; list.push(face); cells.set(key, list);
      }
  }
  return (x: number, z: number) => {
    let hit: { y: number; objectId: string; surfaceId: string } | null = null;
    for (const { points: [a, b, c], objectId } of cells.get(`${cell(x)},${cell(z)}`) ?? []) {
      const det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(det) < 1e-9) continue;
      const v = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / det;
      const w = ((z - a[2]) * (b[0] - a[0]) - (x - a[0]) * (b[2] - a[2])) / det;
      if (Math.min(v, w, 1 - v - w) < -1e-6) continue;
      const y = a[1] + (b[1] - a[1]) * v + (c[1] - a[1]) * w;
      if (!hit || y > hit.y) hit = { y, objectId, surfaceId: objectId };
    }
    return hit;
  };
}

function resample(points: LanePoint[], spacing = 8): LanePoint[] {
  const result: LanePoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / spacing));
    for (let j = 1; j <= count; j++) result.push({ x: a.x + (b.x - a.x) * j / count,
      y: a.y + (b.y - a.y) * j / count, z: a.z + (b.z - a.z) * j / count });
  }
  return result;
}

export function coastalRouteCourse(map: MapDocument) {
  const { required, roads } = routeObjects(map), rows = roads.map(roadRows);
  const combined = rows.flatMap((list, i) => i ? list.slice(1) : list);
  const supportAt = surfaceQuery(pavementFaces([...roads, required("u4-coastal-turn-harbor"), required("u4-coastal-turn-hillside"), ...REST_STOPS.map(stop => required(stop.id))]));
  const supported = (p: LanePoint): LanePoint => {
    const support = supportAt(p.x, p.z);
    if (!support) throw Error(`Coastal course has no pavement at ${p.x},${p.z}`);
    return { ...p, y: support.y };
  };
  const lane = (side: number) => resample(combined.map(([a, b]) => {
    const width = Math.hypot(b[0] - a[0], b[2] - a[2]), t = .5 - side * laneOffset / width;
    return point(a.map((n, i) => n + t * (b[i] - n)) as V3);
  })).map(supported);
  const forward = lane(1), reverse = lane(-1).reverse();
  function turn(side: number) {
    const y = side < 0 ? rows[0][0][0][1] : rows.at(-1)!.at(-1)![0][1], z = side * 40;
    const local: LanePoint[] = [{ x: 320, y, z: laneOffset }, { x: 368, y, z: laneOffset }];
    for (let i = 1; i <= 24; i++) {
      const angle = Math.PI / 2 - Math.PI * i / 24;
      local.push({ x: 368 + 12 * Math.cos(angle), y, z: laneOffset - 12 + 12 * Math.sin(angle) });
    }
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      local.push({ x: 368 - 48 * t, y, z: laneOffset - 24 + (24 - 2 * laneOffset) * smooth(t) });
    }
    return resample(local.map(p => ({ x: side * p.x, y, z: z + side * p.z })), 4).map(supported);
  }
  const eastTurn = turn(1), westTurn = turn(-1);
  const spawns = [...((map.authored_layout as WorldLayout).spawns ?? [])].sort((a, b) => a.position[0] - b.position[0]);
  const fromWestSpawn = [point(spawns[0].position), ...forward.filter(p => p.x > spawns[0].position[0] + .001)];
  const fromEastSpawn = [point(spawns[1].position), ...reverse.filter(p => p.x < spawns[1].position[0] - .001)];
  const restStops = REST_STOPS.map(stop => {
    const bay = required(stop.id), grid = bay.terrain;
    if (!bay.solid || !grid || grid.columns !== 2 || grid.surface !== "firm" || grid.traffic !== "apron") throw Error("Coastal rest stops need solid paved entrances and bays");
    const centers: LanePoint[] = [];
    for (let i = 0; i < grid.points.length; i += 2)
      centers.push(point(midpoint(worldPoint(bay, grid.points[i]), worldPoint(bay, grid.points[i + 1]))));
    const path = resample(centers, 4).map(supported), stopPoint = supported(centers[Math.floor(centers.length / 2)]);
    return { id: stop.id, surfaceId: stop.id, beachId: stop.beachId, path, stop: stopPoint, stopPoint, entry: path[0], exit: path.at(-1)! };
  });
  return { centerline: resample(combined.map(([a, b]) => point(midpoint(a, b)))), forward, reverse, eastTurn, westTurn,
    fromWestSpawn, fromEastSpawn, restStops, roundTrip: [...forward, ...eastTurn.slice(1), ...reverse.slice(1), ...westTurn.slice(1)],
    sectors: (map.regional_manifest?.sectors ?? COASTAL_ROUTE_SECTORS).map(({ id, bounds }) => ({ id, bounds })),
    joins: roads.slice(1).map((road, i) => ({ id: `u4-coastal-join-${i + 1}`, from: roads[i].id, to: road.id,
      point: point(midpoint(...rows[i].at(-1)! as [V3, V3])) })), spawns, supportAt };
}

export type CoastalRouteReport = {
  routeLengthM: number; elevationGainM: number; maxGradePercent: number; minClearanceM: number; minWidthM: number;
  joinCount: number; maxJoinGapM: number; sectorCount: number; navigableBothDirections: boolean;
  waterJoinCount: number; maxWaterGapM: number; landJoinCount: number; maxLandGapM: number;
  minRoadElevationM: number; maxRoadElevationM: number; minShoreDistanceM: number; maxShoreDistanceM: number;
  nearShoreRoadFraction: number; maxCliffDropM: number; cliffFrontLengthM: number; ridgeReliefM: number;
  sandPocketCount: number; drySandAreaM2: number; restStopCount: number; minRestStopWidthM: number;
  minMarshWaterDepthM: number; maxMarshWaterDepthM: number; marshWetAreaM2: number; minWetlandRoadDistanceM: number;
  guardrailPanelCount: number;
};

function terrainRows(object: LayoutObject): V3[][] {
  if (!object.solid || !object.terrain) throw Error(`Coastal landscape needs physical terrain at ${object.id}`);
  const result: V3[][] = [], grid = object.terrain;
  for (let i = 0; i < grid.points.length; i += grid.columns)
    result.push(grid.points.slice(i, i + grid.columns).map(p => worldPoint(object, p)));
  return result;
}

function clipHeight(polygon: V3[], height: number, side: number): V3[] {
  if (!polygon.length) return [];
  const result: V3[] = []; let a = polygon.at(-1)!;
  for (const b of polygon) {
    const u = side * (a[1] - height), v = side * (b[1] - height);
    if ((u < 0) !== (v < 0)) {
      const t = u / (u - v); result.push(a.map((n, i) => mix(n, b[i], t)) as V3);
    }
    if (v >= 0) result.push(b); a = b;
  }
  return result;
}
function horizontalArea(polygon: V3[]) {
  return Math.abs(polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length]; return sum + p[0] * q[2] - q[0] * p[2];
  }, 0)) / 2;
}
function distanceToPath(p: LanePoint, path: LanePoint[]) {
  let distance = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz));
    distance = Math.min(distance, Math.hypot(p.x - mix(a.x, b.x, t), p.z - mix(a.z, b.z, t)));
  }
  return distance;
}

/** Review and collision probes are derived from the edited physical surfaces,
 * including wet beds and the real sand band, rather than stored name markers. */
export function coastalLandscapeWitnesses(map: MapDocument) {
  const { objects, required } = routeObjects(map), course = coastalRouteCourse(map);
  const sea = required("u4-coastal-water-bluffs"), seaLevelM = worldPoint(sea, [0, 1, 0])[1];
  const shore = new Map<string, LanePoint>();
  for (const object of objects.filter(object => /^u4-coastal-cliff-(?:harbor|bluffs|hillside)-toe$/.test(object.id) || /^u4-coastal-dune-(?:west|east)$/.test(object.id))) {
    for (const row of terrainRows(object)) for (let i = 1; i < row.length; i++) {
      const a = row[i - 1], b = row[i];
      if (a[1] >= seaLevelM && b[1] < seaLevelM) {
        const t = (seaLevelM - a[1]) / (b[1] - a[1]), p = point(a.map((n, axis) => mix(n, b[axis], t)) as V3);
        shore.set(p.x.toFixed(3), p); break;
      }
    }
  }
  const shoreline = [...shore.values()].sort((a, b) => a.x - b.x);
  const cliffs = ["harbor", "bluffs", "hillside"].flatMap(suffix => {
    const objectId = `u4-coastal-cliff-${suffix}`, tops = terrainRows(required(objectId)), toes = terrainRows(required(objectId + "-toe"));
    if (tops.length !== toes.length) throw Error("Coastal cliff strata have different row topology");
    return tops.map((row, i) => {
      const top = point(row[1]), toe = point(toes[i].at(-1)!);
      return { objectId, top, toe, dropM: top.y - toe.y, runM: Math.hypot(top.x - toe.x, top.z - toe.z) };
    });
  });
  const beaches = REST_STOPS.map(stop => {
    const beach = required(stop.beachId), rows = terrainRows(beach), row = rows[Math.floor(rows.length / 2)];
    if (beach.terrain?.surface !== "sand") throw Error("Coastal beach pockets need physical sand");
    const dryAreaM2 = pavementFaces([beach]).reduce((area, face) => area + horizontalArea(clipHeight(clipHeight(face.points, seaLevelM + .2, 1), seaLevelM + 2.5, -1)), 0);
    return { objectId: beach.id, point: point(row[4]), dryAreaM2 };
  });
  const marsh = required("u4-coastal-marsh-field"), marshFaces = pavementFaces([marsh]), marshSurface = surfaceQuery(marshFaces);
  let marshWetAreaM2 = 0;
  const wetland = objects.filter(object => object.id.startsWith("u4-coastal-marsh-water-")).map(water => {
    if (water.solid || water.piece !== "coastal-water-visual") throw Error("Marsh channel water must be non-solid");
    const center = worldPoint(water, [0, 1, 0]), support = marshSurface(center[0], center[2]);
    if (!support) throw Error("Marsh channel has no physical bed");
    const a = water.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    for (const face of marshFaces) {
      const clipped = clipFootprint(face.points.map(([x, y, z]): V3 => [(x - center[0]) * c - (z - center[2]) * s, y,
        (x - center[0]) * s + (z - center[2]) * c]), -water.size[0] / 2, water.size[0] / 2, -water.size[2] / 2, water.size[2] / 2);
      marshWetAreaM2 += horizontalArea(clipHeight(clipped, center[1], -1));
    }
    return { objectId: water.id, surfaceId: marsh.id, point: { x: center[0], y: support.y, z: center[2] },
      waterLevelM: center[1], depthM: center[1] - support.y,
      corners: ([-.5, .5] as const).flatMap(x => ([-.5, .5] as const).map(z => point(worldPoint(water, [x, 1, z])))) };
  });
  const marginRow = terrainRows(marsh)[Math.floor(terrainRows(marsh).length / 2)];
  const marshMargins = [point(marginRow[2]), point(marginRow.at(-1)!)];
  const inland = objects.filter(object => /^u4-coastal-inland-(?:harbor|bluffs|hillside)$/.test(object.id));
  const ridgeHeights = inland.flatMap(object => terrainRows(object).flat().map(p => p[1]));
  const shelterClearancePoint = { ...course.restStops[1].stopPoint };
  return { seaLevelM, shoreline, cliffs, beaches, wetland, marshMargins, marshWetAreaM2, shelterClearancePoint,
    ridgeReliefM: Math.max(...ridgeHeights) - Math.min(...ridgeHeights) };
}

function coastalLandscapeReport(map: MapDocument, course: ReturnType<typeof coastalRouteCourse>) {
  const { objects, required } = routeObjects(map), witness = coastalLandscapeWitnesses(map);
  const elevations = course.centerline.map(p => p.y - witness.seaLevelM), minRoadElevationM = Math.min(...elevations), maxRoadElevationM = Math.max(...elevations);
  if (minRoadElevationM < 4 || maxRoadElevationM > 8) throw Error("Coastal road must stay 4–8 m above mean sea level");
  if (witness.shoreline.length < 50) throw Error("Coastal shoreline is missing its physical sea-level edge");
  const distances = course.centerline.map(p => distanceToPath(p, witness.shoreline));
  const minShoreDistanceM = Math.min(...distances), maxShoreDistanceM = Math.max(...distances);
  const nearShoreRoadFraction = distances.filter(distance => distance <= 35).length / distances.length;
  if (minShoreDistanceM < 8 || maxShoreDistanceM > 80 || nearShoreRoadFraction < .65) throw Error("Coastal road is not close to its irregular shoreline");
  const maxCliffDropM = Math.max(...witness.cliffs.map(cliff => cliff.dropM));
  const cliffFrontLengthM = ["harbor", "bluffs", "hillside"].reduce((length, suffix) => {
    const points = witness.cliffs.filter(cliff => cliff.objectId === `u4-coastal-cliff-${suffix}`).map(cliff => cliff.top);
    return length + points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.z - points[i].z), 0);
  }, 0);
  if (maxCliffDropM < 5 || cliffFrontLengthM < 400 || witness.ridgeReliefM < 35) throw Error("Coastal cliffs and inland ridges need measured physical relief");
  if (witness.beaches.length !== 2 || witness.beaches.some(beach => beach.dryAreaM2 < 500)) throw Error("Coastal route needs two substantial physical sand pockets");
  const depths = witness.wetland.map(water => water.depthM), minMarshWaterDepthM = Math.min(...depths), maxMarshWaterDepthM = Math.max(...depths);
  const minWetlandRoadDistanceM = Math.min(...witness.wetland.flatMap(water => water.corners.map(p => distanceToPath(p, course.centerline) - COASTAL_ROUTE_WIDTH_M / 2)));
  if (depths.length < 16 || minMarshWaterDepthM < .25 || maxMarshWaterDepthM > .8 || witness.marshWetAreaM2 < 800 || minWetlandRoadDistanceM < 20)
    throw Error("Coastal marsh needs a shallow physical channel clear of the road");
  if (witness.marshMargins.some(p => p.y <= COASTAL_MARSH_WATER_LEVEL_M)) throw Error("Coastal marsh field needs dry margins above its channel");
  let minRestStopWidthM = Infinity;
  const blocked = laneObstacles(objects, new Set(), 1, 1.8);
  for (const stop of course.restStops) {
    minRestStopWidthM = Math.min(minRestStopWidthM, ...terrainRows(required(stop.id)).map(([a, b]) => Math.hypot(b[0] - a[0], b[2] - a[2])));
    for (const end of [stop.entry, stop.exit]) if (distanceToPath(end, course.forward) > .03) throw Error("Coastal rest stop does not join the actual driving lane");
    for (let i = 1; i < stop.path.length; i++) if (blocked(stop.path[i - 1], stop.path[i], stop.id)) throw Error("Coastal rest-stop access is obstructed");
  }
  if (course.restStops.length !== 2 || minRestStopWidthM < 5.49) throw Error("Coastal rest stops need two accessible paved bays");
  const guardrailPanelCount = objects.filter(object => object.id.startsWith("u4-coastal-rail-") && object.solid && object.parts.some(part => part.solid !== false)).length;
  if (guardrailPanelCount < 40) throw Error("Exposed coastal road needs physical guardrail panels");
  return { minRoadElevationM, maxRoadElevationM, minShoreDistanceM, maxShoreDistanceM, nearShoreRoadFraction,
    maxCliffDropM, cliffFrontLengthM, ridgeReliefM: witness.ridgeReliefM, sandPocketCount: witness.beaches.length,
    drySandAreaM2: witness.beaches.reduce((area, beach) => area + beach.dryAreaM2, 0), restStopCount: course.restStops.length, minRestStopWidthM,
    minMarshWaterDepthM, maxMarshWaterDepthM, marshWetAreaM2: witness.marshWetAreaM2, minWetlandRoadDistanceM, guardrailPanelCount };
}

function edgeGap(a: V3[], b: V3[]) {
  if (a.length !== b.length) throw Error("Coastal edge topology differs");
  return Math.max(...a.map((p, i) => Math.hypot(...p.map((n, axis) => n - b[i][axis]))));
}

/** Metrics come from physical catalog/grid triangles and box undersides, never
 * review markers. This fixed pilot deliberately rejects a changed/broken route. */
export function validateCoastalRouteGeometry(map: MapDocument): CoastalRouteReport {
  const { objects, roads, required } = routeObjects(map), rows = roads.map(roadRows);
  const gaps = rows.slice(1).map((list, i) => edgeGap(rows[i].at(-1)!, list[0]));
  const maxJoinGapM = Math.max(...gaps);
  if (maxJoinGapM > COASTAL_ROUTE_LIMITS.joinM) throw Error("Coastal pavement join exceeds 0.02 m");
  const allRows = rows.flat(), minWidthM = Math.min(...allRows.map(([a, b]) => Math.hypot(b[0] - a[0], b[2] - a[2])));
  if (minWidthM < COASTAL_ROUTE_WIDTH_M - .001) throw Error("Coastal pavement is narrower than 8.5 m");
  const faces = pavementFaces(roads);
  const maxGradePercent = Math.max(...faces.map(({ points: [a, b, c] }) => {
    const u = b.map((n, i) => n - a[i]), v = c.map((n, i) => n - a[i]);
    const ny = u[2] * v[0] - u[0] * v[2];
    if (Math.abs(ny) < 1e-9) return 0;
    return 100 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[0] * v[1] - u[1] * v[0]) / Math.abs(ny);
  }));
  if (maxGradePercent > COASTAL_ROUTE_LIMITS.gradePercent) throw Error("Coastal physical pavement grade exceeds 8 percent");
  const deck = required("u4-coastal-lookout-deck"), part = deck.parts[0];
  if (!deck.solid || deck.terrain || deck.road || deck.model || deck.parts.length !== 1 || part?.shape !== "box" || part.solid === false || part.rise)
    throw Error("Coastal overhead clearance needs the solid authored box underside");
  const angle = deck.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const center = worldPoint(deck, part.position), width = part.size[0] * deck.size[0], depth = part.size[2] * deck.size[2];
  const underside = center[1] - part.size[1] * deck.size[1] / 2;
  const bayFaces = pavementFaces([required("u4-coastal-rest-east")]);
  const overlaps = bayFaces.flatMap(face => clipFootprint(face.points.map(([x, y, z]): V3 =>
    [(x - center[0]) * c - (z - center[2]) * s, y, (x - center[0]) * s + (z - center[2]) * c]), -width / 2, width / 2, -depth / 2, depth / 2));
  if (!overlaps.length) throw Error("Coastal overlook shelter does not cover its paved rest stop");
  const minClearanceM = underside - Math.max(...overlaps.map(p => p[1]));
  if (minClearanceM < COASTAL_ROUTE_LIMITS.clearanceM) throw Error("Coastal overhead clearance is below 6 m");
  let maxLandGapM = 0, maxWaterGapM = 0;
  const suffixes = ["harbor", "bluffs", "hillside"];
  for (let i = 0; i < 2; i++) {
    const lands = suffixes.slice(i, i + 2).map(name => required(`u4-coastal-land-${name}`));
    const edges = lands.map((land, index) => {
      if (!land.solid || !land.terrain) throw Error("Coastal land needs physical terrain");
      const grid = land.terrain, edge = index ? grid.points.slice(0, grid.columns) : grid.points.slice(-grid.columns);
      return edge.map(p => worldPoint(land, p));
    });
    maxLandGapM = Math.max(maxLandGapM, edgeGap(edges[0], edges[1]));
    const waters = suffixes.slice(i, i + 2).map(name => required(`u4-coastal-water-${name}`));
    if (waters.some(water => water.solid || water.piece !== "coastal-water-visual")) throw Error("Coastal water needs non-solid mean surfaces");
    const waterEdges = waters.map((water, index) => [-.5, .5].map(z => worldPoint(water, [index ? -.5 : .5, 1, z])));
    maxWaterGapM = Math.max(maxWaterGapM, edgeGap(waterEdges[0], waterEdges[1]));
  }
  if (maxLandGapM > COASTAL_ROUTE_LIMITS.landJoinM) throw Error("Coastal land join exceeds 0.02 m");
  if (maxWaterGapM > COASTAL_ROUTE_LIMITS.waterJoinM) throw Error("Coastal water join exceeds 0.001 m");
  const course = coastalRouteCourse(map), graph = buildDrivingMap(objects);
  for (const path of [course.fromWestSpawn, course.fromEastSpawn]) {
    const first = path[0], last = path.at(-2)!, yaw = first.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    const start = locateLane(graph, first, yaw), end = locateLane(graph, last, yaw);
    const route = start && end && lanePath(graph, start, end);
    if (!route || roads.some(road => !route.some(index => graph.lanes[index].road === road.id))) throw Error("Coastal driving lanes do not connect both settlements");
  }
  let routeLengthM = 0, elevationGainM = 0;
  for (let i = 1; i < course.centerline.length; i++) {
    const a = vector(course.centerline[i - 1]), b = vector(course.centerline[i]);
    routeLengthM += Math.hypot(...b.map((n, axis) => n - a[axis]));
    elevationGainM += Math.max(0, b[1] - a[1]);
  }
  if (routeLengthM < 600 || routeLengthM > 1000) throw Error("Coastal route must span 0.6–1 km");
  return { routeLengthM, elevationGainM, maxGradePercent, minClearanceM, minWidthM, joinCount: gaps.length,
    maxJoinGapM, sectorCount: 3, navigableBothDirections: true, waterJoinCount: 2, maxWaterGapM, landJoinCount: 2, maxLandGapM,
    ...coastalLandscapeReport(map, course) };
}
