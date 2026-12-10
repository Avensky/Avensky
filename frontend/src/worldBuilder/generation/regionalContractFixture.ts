import { emptyLayout, parseLayout, type LayoutObject, type LayoutScopeBounds, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { parseMapDocument, type MapDocument } from "../document/mapDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";

export type RegionalFixtureSector = { id: string; bounds: LayoutScopeBounds; objectIds: string[] };
export type RegionalSeamWitness = {
  id: string;
  kind: "road" | "water";
  sectorIds: [string, string];
  objectIds: [string, string];
  /** Review markers only. Validation derives the physical edges from objects. */
  points: V3[];
};
export type RegionalContractFixture = {
  map: MapDocument;
  sectors: RegionalFixtureSector[];
  sharedFeatures: { objectId: string; ownerSectorId: string; sectorIds: string[] }[];
  seamWitnesses: RegionalSeamWitness[];
  savedLocation: { id: string; sectorId: string; surfaceId: string; deckId: string; position: V3 };
  protectedParcel: { id: string; sectorId: string; objectIds: string[]; bounds: LayoutScopeBounds };
};

export const REGIONAL_ROAD_SEAM_TOLERANCE_M = .02;
// These fixture reaches share a static mean surface. Wave sampling uses world coordinates.
export const REGIONAL_WATER_SEAM_TOLERANCE_M = .001;
const roadHeight = (x: number) => 6 + .04 * x;
const ROAD_WIDTH = 8.5;

/** Source-only integration fixture: no installed map, private model or live admission changes. */
export function regionalContractFixture(): RegionalContractFixture {
  const road = (id: string, stations: number[]) => {
    const item = terrainPatch(id, id, stations.map(x => [
      [x, roadHeight(x), ROAD_WIDTH / 2], [x, roadHeight(x), -ROAD_WIDTH / 2],
    ]), "#505457", "terrain-grid", "firm");
    item.terrain!.traffic = "two-way";
    return item;
  };
  const land = (id: string, xs: number[]) => terrainPatch(id, id,
    [-64, 24].map(z => xs.map(x => [x, roadHeight(x) - .2, z] as V3)),
    "#708749", "terrain-grid", "grass");
  const halfDiagonalWidth = ROAD_WIDTH / (2 * Math.sqrt(2));
  const bridge = terrainPatch("u4-bridge-deck", "Shared upper deck", [-24, 24].map(p => [
    [p - halfDiagonalWidth, 14, p + halfDiagonalWidth],
    [p + halfDiagonalWidth, 14, p - halfDiagonalWidth],
  ]), "#6b7075", "terrain-grid", "firm");
  bridge.terrain!.traffic = "two-way";
  const plot = terrainPatch("u4-protected-plot", "Protected parcel", [-40, -24].map(z =>
    [-72, -56].map(x => [x, roadHeight(x) - .18, z] as V3)),
  "#87985f", "terrain-grid", "grass");
  plot.locked = true;

  const west = [land("u4-land-west", [-128, 0]), road("u4-road-west", [-96, -48, 0]),
    colliderBox("u4-water-west", "coastal-water-visual", [-64, -2, 44], [128, 2, 40], "#2b7187", 0, false)];
  const east = [land("u4-land-east", [0, 128]), road("u4-road-east", [0, 48, 96]),
    colliderBox("u4-water-east", "coastal-water-visual", [64, -2, 44], [128, 2, 40], "#2b7187", 0, false)];
  const parcelBounds: LayoutScopeBounds = { min: [-72, 2, -40], max: [-56, 5, -24] };
  const layout = parseLayout({
    ...emptyLayout("u4_regional_fixture"), title: "U4 two-sector contract fixture", ground: false, repeat: false,
    objects: [...west, ...east, bridge, plot],
    spawns: [
      { id: "spawn-u4-west", team: "red", position: [-80, roadHeight(-80), -2], yaw: 90 },
      { id: "spawn-u4-east", team: "blue", position: [80, roadHeight(80), 2], yaw: -90 },
    ],
    groups: [
      { id: "u4-west", name: "West sector", kind: "district", parentId: null, objectIds: [...west.map(o => o.id), bridge.id] },
      { id: "u4-east", name: "East sector", kind: "district", parentId: null, objectIds: east.map(o => o.id) },
      { id: "u4-parcel", name: "Protected parcel", kind: "block", parentId: "u4-west", objectIds: [plot.id], bounds: parcelBounds },
    ],
  });
  const map = parseMapDocument({
    schema_version: 2, map_id: layout.map_id,
    coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
    cell: [256, 128], surface: { road_y: 6 },
    layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
    visuals: [], roads: [], buildings: [], authored_layout: layout,
  });
  return {
    map,
    sectors: [
      { id: "u4-west", bounds: { min: [-128, -16, -64], max: [0, 32, 64] }, objectIds: [...west.map(o => o.id), bridge.id, plot.id] },
      { id: "u4-east", bounds: { min: [0, -16, -64], max: [128, 32, 64] }, objectIds: [...east.map(o => o.id), bridge.id] },
    ],
    sharedFeatures: [{ objectId: bridge.id, ownerSectorId: "u4-west", sectorIds: ["u4-west", "u4-east"] }],
    seamWitnesses: [
      { id: "u4-road-seam", kind: "road", sectorIds: ["u4-west", "u4-east"], objectIds: ["u4-road-west", "u4-road-east"],
        points: [[0, 6, -ROAD_WIDTH / 2], [0, 6, 0], [0, 6, ROAD_WIDTH / 2]] },
      { id: "u4-water-seam", kind: "water", sectorIds: ["u4-west", "u4-east"], objectIds: ["u4-water-west", "u4-water-east"],
        points: [[0, 0, 24], [0, 0, 44], [0, 0, 64]] },
    ],
    savedLocation: { id: "u4-saved-upper-deck", sectorId: "u4-west", surfaceId: bridge.id,
      deckId: bridge.id, position: [-8, 14, -8] },
    protectedParcel: { id: "u4-parcel", sectorId: "u4-west", objectIds: [plot.id], bounds: parcelBounds },
  };
}

function worldPoint(item: LayoutObject, [x, y, z]: V3): V3 {
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  return [item.position[0] + c * x * item.size[0] + s * z * item.size[2],
    item.position[1] + y * item.size[1],
    item.position[2] - s * x * item.size[0] + c * z * item.size[2]];
}

function edgeAtBoundary(item: LayoutObject, kind: RegionalSeamWitness["kind"], x: number): V3[] {
  let candidates: V3[][];
  if (kind === "road") {
    const grid = item.terrain;
    if (!item.solid || !grid || grid.columns !== 2 || grid.surface !== "firm" || grid.traffic !== "two-way")
      throw Error("Road seam needs a solid two-way pavement ribbon");
    candidates = [grid.points.slice(0, 2), grid.points.slice(-2)].map(edge => edge.map(p => worldPoint(item, p)));
  } else {
    if (!isWaterRegion(item) || item.solid) throw Error("Water seam needs a non-solid water region");
    const corners = ([[-.5, 1, -.5], [.5, 1, -.5], [.5, 1, .5], [-.5, 1, .5]] as V3[])
      .map(p => worldPoint(item, p));
    candidates = corners.map((p, i) => [p, corners[(i + 1) % corners.length]]);
  }
  const edge = candidates.find(points => points.every(p => Math.abs(p[0] - x) <= REGIONAL_ROAD_SEAM_TOLERANCE_M));
  if (!edge) throw Error(`${kind} seam does not reach the sector boundary`);
  return [...edge].sort((a, b) => a[2] - b[2]);
}

/** Validate the actual generated edges; review markers cannot certify a broken seam.
 * This fixture uses two sectors adjacent along X. Runtime admission and sector loading
 * remain separate consumers of the regional manifest contract. */
export function validateRegionalFixtureSeams(fixture: RegionalContractFixture) {
  const layout = parseMapDocument(fixture.map).authored_layout as WorldLayout;
  const objects = new Map(layout.objects.map(o => [o.id, o]));
  const sectors = new Map(fixture.sectors.map(sector => [sector.id, sector]));
  const counts = { roadSeams: 0, waterSeams: 0 };
  for (const seam of fixture.seamWitnesses) {
    const [west, east] = seam.sectorIds.map(id => sectors.get(id));
    if (!west || !east || west.id === east.id || Math.abs(west.bounds.max[0] - east.bounds.min[0]) > 1e-7)
      throw Error("Seam needs adjacent west and east sectors");
    const items = seam.objectIds.map((id, i) => {
      const item = objects.get(id), sector = i === 0 ? west : east;
      if (!item || !sector.objectIds.includes(id)) throw Error("Seam references a missing sector object");
      return item;
    });
    const x = west.bounds.max[0];
    const [a, b] = items.map(item => edgeAtBoundary(item, seam.kind, x));
    const tolerance = seam.kind === "water" ? REGIONAL_WATER_SEAM_TOLERANCE_M : REGIONAL_ROAD_SEAM_TOLERANCE_M;
    for (const t of [0, .25, .5, .75, 1]) {
      const interpolate = (edge: V3[]) => edge[0].map((v, i) => v + t * (edge[1][i] - v));
      const p = interpolate(a), q = interpolate(b);
      if (Math.hypot(...p.map((v, i) => v - q[i])) > tolerance)
        throw Error(`${seam.kind} seam geometry exceeds ${tolerance} m`);
      if (seam.kind === "water") {
        const z = (p[2] + q[2]) / 2;
        const surfaces = items.map(item => waterSurfaceAt([item], x, z));
        if (surfaces.some(y => y === null) || Math.abs(surfaces[0]! - surfaces[1]!) > tolerance)
          throw Error("Water seam has a gap or incompatible mean surface");
      }
    }
    if (seam.kind === "road") counts.roadSeams++;
    else counts.waterSeams++;
  }
  if (counts.roadSeams !== 1 || counts.waterSeams !== 1) throw Error("Fixture needs one road and one water seam");
  return counts;
}
