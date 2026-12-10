import { type LanePoint, buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { lanePath, locateLane } from "../../navigation/lanes/laneRoute.ts";
import { emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { parseMapDocument, type MapDocument } from "../document/mapDocument.ts";
import { terrainIndices, terrainPatch } from "../document/terrainGrid.ts";
import { modelAsset, newModel } from "../models/modelCatalog.ts";
import { newRoad, roadAsset } from "../roads/roadCatalog.ts";
import { colliderBox } from "./excavation.ts";
import { clipFootprint } from "./terrainCuts.ts";

/** Authored local coordinates, not a survey or a second installed world. */
export const COASTAL_ROUTE_WORLD_ID = "avensky-u4-coastal-route-pilot";
export const COASTAL_ROUTE_WIDTH_M = 8.5;
export const COASTAL_ROUTE_SECTORS = [
  { id: "u4-coastal-harbor", bounds: [-384, -192, -128, 192] as [number, number, number, number] },
  { id: "u4-coastal-bluffs", bounds: [-128, -192, 128, 192] as [number, number, number, number] },
  { id: "u4-coastal-hillside", bounds: [128, -192, 384, 192] as [number, number, number, number] },
];
export const COASTAL_ROUTE_ROAD_IDS = ["u4-coastal-road-harbor", "u4-coastal-road-harbor-grade",
  "u4-coastal-road-bluffs", "u4-coastal-road-hillside-grade", "u4-coastal-road-hillside"];
export const COASTAL_ROUTE_LIMITS = { joinM: .02, landJoinM: .02, waterJoinM: .001, gradePercent: 8, clearanceM: 6 };
export const coastalRouteViews = [
  { id: "harbor-from-hillside", name: "Harbor from the hillside", position: [180, 70, -75] as V3, target: [-220, 8, 30] as V3 },
  { id: "shoreline-review-camera", name: "Shoreline review camera", position: [180, 45, 220] as V3, target: [-70, 12, -10] as V3 },
  { id: "airborne-corridor-review", name: "Airborne corridor review camera", position: [0, 360, 400] as V3, target: [0, 12, 0] as V3 },
];

const laneOffset = COASTAL_ROUTE_WIDTH_M * .24;
const smooth = (t: number) => t * t * (3 - 2 * t);
function sourcePoint(x: number): V3 {
  const t = Math.max(0, Math.min(1, (x + 224) / 448)), bend = smooth(t);
  return [x, 6 + 20 * bend, -40 + 80 * bend];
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

/** Every paved grade and shoreline is an ordinary editable terrain mesh. */
export function regionalCoastalRouteFixture(mapId = "road_precision"): MapDocument {
  const rows = ribbonRows(), objects: LayoutObject[] = [];
  for (const [i, sector] of COASTAL_ROUTE_SECTORS.entries()) {
    const [x0, , x1] = sector.bounds, suffix = ["harbor", "bluffs", "hillside"][i];
    const xs = Array.from({ length: 33 }, (_, n) => x0 + (x1 - x0) * n / 32);
    objects.push(terrainPatch(`u4-coastal-land-${suffix}`, `${suffix} coastal terrain`, xs.map(x => {
      const [, y, z] = sourcePoint(x);
      const flat = Math.abs(x) >= 224 ? 48 : 12;
      return [[x, y + 24 + 8 * Math.cos(x / 90), -192], [x, y + 14, z - 96],
        [x, y - .2, z - flat], [x, y - .2, z + flat], [x, Math.max(.8, y - 9), z + 62],
        [x, -.2, 112]] as V3[];
    }), "#768a52", "terrain-grid", "grass"));
    objects.push(colliderBox(`u4-coastal-water-${suffix}`, "coastal-water-visual",
      [(x0 + x1) / 2, -2, 152], [x1 - x0, 2, 80], "#2b7187", 0, false));
  }
  objects.push(measuredRoad(COASTAL_ROUTE_ROAD_IDS[0], -272, 6, -40));
  for (const [i, [x0, x1]] of [[-224, -128], [-128, 128], [128, 224]].entries()) {
    const road = terrainPatch(COASTAL_ROUTE_ROAD_IDS[i + 1], "Coastal ascent", rows.filter(row => {
      const x = (row[0][0] + row[1][0]) / 2;
      return x >= x0 - 1e-8 && x <= x1 + 1e-8;
    }), "#505457", "terrain-grid", "firm");
    road.terrain!.traffic = "two-way";
    objects.push(road);
  }
  objects.push(measuredRoad(COASTAL_ROUTE_ROAD_IDS[4], 272, 26, 40));
  for (const side of [-1, 1]) {
    const y = side < 0 ? 6 : 26, suffix = side < 0 ? "harbor" : "hillside";
    const apron = terrainPatch(`u4-coastal-turn-${suffix}`, `${suffix} turning apron`,
      [320, 384].map(x => [0, 64].map(z => [side * x, y, side * z] as V3)), "#65696a", "terrain-grid", "firm");
    apron.terrain!.traffic = "apron";
    objects.push(apron);
    const cafe = modelAsset("commercial-cafe-01-3x2")!, x = side * 274, z = side * 40 - 34;
    objects.push(colliderBox(`u4-coastal-cafe-pad-${suffix}`, "building", [x, y - .2, z], [27, .2, 20], "#b0aaa0"));
    objects.push({ id: `u4-coastal-cafe-${suffix}`, name: `${suffix} café`, piece: "prefab-commercial-cafe-01-3x2",
      position: [x, y, z], size: [...cafe.size], yaw: 0, color: "#8290a0", locked: false, solid: true, parts: [], model: newModel(cafe) });
    for (const offset of [-30, 30]) objects.push(colliderBox(`u4-coastal-house-${suffix}-${offset < 0 ? "a" : "b"}`,
      "building", [x + offset, y, z - 6], [16, offset < 0 ? 9 : 14, 14], offset < 0 ? "#ceb89a" : "#d9cfb9"));
  }
  objects.push(colliderBox("u4-coastal-quay", "building", [-274, -.5, 126], [64, 2, 32], "#9b9a8b"));
  objects.push(colliderBox("u4-coastal-harbor-tower", "building", [-296, 1.5, 124], [3, 26, 3], "#d2a14e"));
  objects.push(colliderBox("u4-coastal-harbor-boom", "building", [-283, 24, 124], [29, 2, 3], "#d2a14e"));
  objects.push(colliderBox("u4-coastal-lookout-deck", "building", [0, 23, 0], [10, 1, 36], "#c3c6c4"));
  for (const z of [-16, 16]) objects.push(colliderBox(`u4-coastal-lookout-pier-${z < 0 ? "inland" : "shore"}`,
    "building", [0, 15, z], [2, 8, 2], "#a4a99f"));
  const plot = terrainPatch("u4-coastal-protected-plot", "Reserved hillside plot",
    [160, 184].map(x => [-70, -50].map(z => [x, sourcePoint(x)[1] + 9, z] as V3)), "#8b9661", "terrain-grid", "grass");
  plot.locked = true;
  objects.push(plot);
  const layout = parseLayout({ ...emptyLayout(mapId), title: "U4 connected coastal route pilot", ground: false,
    repeat: false, objects, spawns: [
      { id: "spawn-u4-coastal-harbor", team: "red", position: [-304, 6, -40 + laneOffset], yaw: 90 },
      { id: "spawn-u4-coastal-hillside", team: "blue", position: [304, 26, 40 - laneOffset], yaw: -90 },
    ] });
  return parseMapDocument({ schema_version: 2, map_id: mapId,
    coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" }, cell: [800, 416],
    surface: { road_y: 6 }, layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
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
  const supportAt = surfaceQuery(pavementFaces([...roads, required("u4-coastal-turn-harbor"), required("u4-coastal-turn-hillside")]));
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
    const y = side < 0 ? 6 : 26, z = side * 40;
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
  return { centerline: resample(combined.map(([a, b]) => point(midpoint(a, b)))), forward, reverse, eastTurn, westTurn,
    fromWestSpawn, fromEastSpawn, roundTrip: [...forward, ...eastTurn.slice(1), ...reverse.slice(1), ...westTurn.slice(1)],
    sectors: (map.regional_manifest?.sectors ?? COASTAL_ROUTE_SECTORS).map(({ id, bounds }) => ({ id, bounds })),
    joins: roads.slice(1).map((road, i) => ({ id: `u4-coastal-join-${i + 1}`, from: roads[i].id, to: road.id,
      point: point(midpoint(...rows[i].at(-1)! as [V3, V3])) })), spawns, supportAt };
}

export type CoastalRouteReport = {
  routeLengthM: number; elevationGainM: number; maxGradePercent: number; minClearanceM: number; minWidthM: number;
  joinCount: number; maxJoinGapM: number; sectorCount: number; navigableBothDirections: boolean;
  waterJoinCount: number; maxWaterGapM: number; landJoinCount: number; maxLandGapM: number;
};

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
  const overlaps = faces.flatMap(face => clipFootprint(face.points.map(([x, y, z]): V3 =>
    [(x - center[0]) * c - (z - center[2]) * s, y, (x - center[0]) * s + (z - center[2]) * c]), -width / 2, width / 2, -depth / 2, depth / 2));
  if (!overlaps.length) throw Error("Coastal overhead deck does not cross the route");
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
    maxJoinGapM, sectorCount: 3, navigableBothDirections: true, waterJoinCount: 2, maxWaterGapM, landJoinCount: 2, maxLandGapM };
}
