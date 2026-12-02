import { emptyLayout, parseLayout, pieceById, type LayoutGroup, type LayoutObject, type V3, type WorldLayout } from '../document/layoutDocument.ts';
import { mapExport, parseMapText, type MapDocument } from '../document/mapDocument.ts';
import { roadRibbonFromCurve, type RoadCurve } from '../roads/parametricRoad.ts';
import { coastalTerrain } from './coastalTerrain.ts';
import { colliderBox, excavateRoute } from './excavation.ts';
import { CARRIER, guardrail } from './harborPieces.ts';

export const HARBOR_LOOP_ID = 'harbor_loop';
export const HARBOR_LOOP_WATER_SPAN = 4096;
export const HARBOR_LOOP_SEA_LEVEL = -8;
export const HARBOR_LOOP_BRIDGE_HEIGHT = 52;
export const HARBOR_LOOP_ROAD_WIDTH = 18;
export const HARBOR_LOOP_LAKE = { center: [-900, 1000] as [number, number], radius: [350, 230] as [number, number] };
export const HARBOR_LOOP_TUNNEL = { x: -1300, from: -160, to: 160, clearance: 8 };
export const HARBOR_LOOP_NAVAL_BERTHS = [
  { id: 'naval-berth-red', position: [1120, HARBOR_LOOP_SEA_LEVEL, -520] as V3, yaw: 0 },
  { id: 'naval-berth-blue', position: [1120, HARBOR_LOOP_SEA_LEVEL, 520] as V3, yaw: 180 },
];
const SHORE_TOP = -.25, SEABED = -60.04, TERRAIN_PATCH = 480, SHORE_STEP = 20;
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (x: number, y: number, z: number): V3 => [round(x), round(y), round(z)];
const lerp = (a: V3, b: V3, t: number): V3 => a.map((n, i) => n + (b[i] - n) * t) as V3;
const line = (a: V3, b: V3): RoadCurve => ({ point: t => lerp(a, b, t), tangent: () => b.map((n, i) => n - a[i]) as V3 });
const arc = (x: number, z: number, radius: number, start: number, end: number): RoadCurve => ({
  point: t => [x + radius * Math.cos(start + (end - start) * t), 0, z + radius * Math.sin(start + (end - start) * t)],
  tangent: t => [-radius * (end - start) * Math.sin(start + (end - start) * t), 0, radius * (end - start) * Math.cos(start + (end - start) * t)],
});

/** The analytic centerline is shared by construction and deterministic driving QA.
 * A circular plan and sin-squared vertical profile meet both avenues with a
 * level tangent. Maximum grade is 52 / 650 = 8%, with no abrupt ramp crest. */
export const harborLoopBridgeCurve: RoadCurve = {
  point: t => [200 + 650 * Math.sin(Math.PI * t), HARBOR_LOOP_BRIDGE_HEIGHT * Math.sin(Math.PI * t) ** 2, -650 * Math.cos(Math.PI * t)],
  tangent: t => [650 * Math.PI * Math.cos(Math.PI * t), HARBOR_LOOP_BRIDGE_HEIGHT * Math.PI * Math.sin(2 * Math.PI * t), 650 * Math.PI * Math.sin(Math.PI * t)],
};
export const harborLoopRiverViaduct: RoadCurve = {
  point: t => [200 - 700 * t, 16 * Math.sin(Math.PI * t) ** 2, 650],
  tangent: t => [-700, 16 * Math.PI * Math.sin(2 * Math.PI * t), 0],
};
export type HarborCourseSection = { id: string; name: string; curve: RoadCurve; length: number; tunnel?: boolean; offshore?: boolean };
export const harborLoopCourseSections: HarborCourseSection[] = [
  { id: 'south-avenue', name: 'South coast avenue', curve: line([-1140, 0, -650], [200, 0, -650]), length: 1340 },
  { id: 'high-bridge', name: 'Harbor high bridge', curve: harborLoopBridgeCurve, length: 650 * Math.PI, offshore: true },
  { id: 'river-viaduct', name: 'River viaduct', curve: harborLoopRiverViaduct, length: 700 },
  { id: 'north-avenue', name: 'North shore avenue', curve: line([-500, 0, 650], [-1140, 0, 650]), length: 640 },
  { id: 'north-bend', name: 'North headland bend', curve: arc(-1140, 490, 160, Math.PI / 2, Math.PI), length: 80 * Math.PI },
  { id: 'west-north', name: 'Headland north approach', curve: line([-1300, 0, 490], [-1300, 0, 160]), length: 330 },
  { id: 'headland-tunnel', name: 'Headland tunnel', curve: line([-1300, 0, 160], [-1300, 0, -160]), length: 320, tunnel: true },
  { id: 'west-south', name: 'Headland south approach', curve: line([-1300, 0, -160], [-1300, 0, -490]), length: 330 },
  { id: 'south-bend', name: 'South headland bend', curve: arc(-1140, -490, 160, Math.PI, 1.5 * Math.PI), length: 80 * Math.PI },
];
function sampled(curve: RoadCurve, length: number, step: number): V3[] {
  const count = Math.ceil(length / step);
  return Array.from({ length: count + 1 }, (_, i) => point(...curve.point(i / count)));
}
export function harborLoopBridgePath(step = 8): V3[] { return sampled(harborLoopBridgeCurve, 650 * Math.PI, step); }
export function harborLoopCoursePath(step = 8): V3[] {
  return harborLoopCourseSections.flatMap((section, i) => sampled(section.curve, section.length, step).slice(i ? 1 : 0));
}

/** A tidal lake/river shares the sea datum; no invisible land plate blocks it.
 * The river is a broad, naturally bending mouth, not a painted water texture. */
export function harborLoopRiverPath(): V3[] {
  const a: V3 = [-700, -8, 950], b: V3 = [-320, -8, 940], c: V3 = [-40, -8, 530], d: V3 = [-140, -8, 250];
  return Array.from({ length: 65 }, (_, i) => {
    const t = i / 64, u = 1 - t;
    return point(...a.map((n, axis) => u ** 3 * n + 3 * u ** 2 * t * b[axis] + 3 * u * t ** 2 * c[axis] + t ** 3 * d[axis]) as V3);
  });
}

type Interval = [number, number];
function subtract(intervals: Interval[], hole: Interval): Interval[] {
  return intervals.flatMap(([a, b]) => hole[1] <= a || hole[0] >= b ? [[a, b] as Interval] :
    [[a, Math.min(b, hole[0])], [Math.max(a, hole[1]), b]].filter(([x, y]) => y - x > .02) as Interval[]);
}
function shoreBounds(z: number): Interval {
  const ellipse = Math.sqrt(Math.max(0, 1 - (z / 1600) ** 2));
  const t = Math.min(1, Math.abs(z) / 650), smooth = t * t * (3 - 2 * t);
  return [-700 - 1250 * ellipse, Math.min(-700 + 1250 * ellipse, -600 + 1100 * smooth)];
}

/** Pack the surveyed 20 m shoreline bands into editable 480 m terrain patches.
 * Interior pieces share the same flat buildable top; the lake and river are
 * true holes all the way to the seafloor. Keeping simple authored boxes avoids
 * a second, render-only terrain collision representation. */
function cityTerrain(): LayoutObject[] {
  const patches = new Map<string, LayoutObject>(), river = harborLoopRiverPath();
  for (let z0 = -1500; z0 < 1500; z0 += SHORE_STEP) {
    const z1 = z0 + SHORE_STEP, z = (z0 + z1) / 2;
    const ends = [shoreBounds(z0), shoreBounds(z), shoreBounds(z1)];
    let ranges: Interval[] = [[Math.max(...ends.map(b => b[0])), Math.min(...ends.map(b => b[1]))]];
    const [lx, lz] = HARBOR_LOOP_LAKE.center, [rx, rz] = HARBOR_LOOP_LAKE.radius;
    const lakeDistance = Math.max(0, Math.abs(z - lz) - SHORE_STEP / 2);
    if (lakeDistance < rz) {
      const width = rx * Math.sqrt(1 - (lakeDistance / rz) ** 2);
      ranges = subtract(ranges, [lx - width, lx + width]);
    }
    // Conservative buffered centerline intervals leave at least an 86 m wet
    // channel, including the bends and the viaduct crossing.
    river.slice(1).forEach((b, i) => {
      const a = river[i], radius = 43;
      if (Math.max(a[2], b[2]) + radius < z0 || Math.min(a[2], b[2]) - radius > z1) return;
      const low = Math.max(0, Math.min(1, (z0 - radius - a[2]) / (b[2] - a[2])));
      const high = Math.max(0, Math.min(1, (z1 + radius - a[2]) / (b[2] - a[2])));
      const x1 = a[0] + (b[0] - a[0]) * low, x2 = a[0] + (b[0] - a[0]) * high;
      ranges = subtract(ranges, [Math.min(x1, x2) - radius, Math.max(x1, x2) + radius]);
    });
    for (const [min, max] of ranges) {
      let x = min;
      while (x < max - .02) {
        const px = Math.floor(x / TERRAIN_PATCH), pz = Math.floor(z / TERRAIN_PATCH);
        const end = Math.min(max, (px + 1) * TERRAIN_PATCH), key = `${px}-${pz}`;
        if (!patches.has(key)) patches.set(key, {
          id: `city-land-${key}`, name: 'City foundation · shoreline terrain', piece: 'coastal-land',
          position: [(px + .5) * TERRAIN_PATCH, SEABED, (pz + .5) * TERRAIN_PATCH],
          size: [TERRAIN_PATCH, SHORE_TOP - SEABED, TERRAIN_PATCH], yaw: 0, color: '#7d8468', solid: true, locked: false, parts: [],
        });
        const patch = patches.get(key)!;
        patch.parts.push({ shape: 'box', position: [round(((x + end) / 2 - patch.position[0]) / TERRAIN_PATCH), .5, round((z - patch.position[2]) / TERRAIN_PATCH)],
          size: [round((end - x) / TERRAIN_PATCH), 1, round(SHORE_STEP / TERRAIN_PATCH)] });
        x = end;
      }
    }
  }
  // Empty portions of a boundary patch must not enlarge the map cell or the
  // editor's focus frame beyond the actual shoreline.
  return [...patches.values()].map(patch => {
    for (const axis of [0, 2]) {
      const low = Math.min(...patch.parts.map(part => part.position[axis] - part.size[axis] / 2));
      const high = Math.max(...patch.parts.map(part => part.position[axis] + part.size[axis] / 2));
      const center = (low + high) / 2, span = high - low;
      patch.position[axis] += center * patch.size[axis];
      patch.size[axis] *= span;
      for (const part of patch.parts) {
        part.position[axis] = (part.position[axis] - center) / span;
        part.size[axis] /= span;
      }
    }
    return patch;
  });
}

/** New-project terrain/course source. Existing saved documents are not migrated. */
export function harborLoop(): WorldLayout {
  let doc: WorldLayout = { ...emptyLayout(HARBOR_LOOP_ID), title: 'Harbor Loop', base: 'replace', ground: false, repeat: false, objects: [], spawns: [] };
  const district = new Set<string>(), headland = new Set<string>(), lakeside = new Set<string>();
  const add = (id: string, name: string, piece: string, position: V3, size: V3, color: string, solid = true, yaw = 0) => {
    const item = colliderBox(id, piece, position, size, color, yaw, solid);
    item.name = name; doc.objects.push(item); return item;
  };
  for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++)
    add(`sea-${x}-${z}`, 'Open harbor water', 'coastal-water-visual', [-1792 + x * 512, HARBOR_LOOP_SEA_LEVEL - .04, -1792 + z * 512], [512, .04, 512], '#296a79', false);
  for (const item of cityTerrain()) { doc.objects.push(item); (item.position[2] > 700 ? lakeside : district).add(item.id); }

  // Excavatable core and low shoulders leave an actual bore in the headland.
  // Both portals stand outside the rock, with an unobstructed road approach.
  const hill = add('headland-hill', 'Headland tunnel ridge', 'mountain-harbor-loop', [-1300, SHORE_TOP, 0], [300, 112, 280], '#788071');
  hill.parts = [
    { shape: 'box', position: [0, .17, 0], size: [1, .34, 1] },
    { shape: 'box', position: [0, .49, 0], size: [.80, .30, .82] },
    { shape: 'box', position: [0, .82, 0], size: [.46, .36, .52] },
  ];
  headland.add(hill.id);
  const borePoints: V3[] = Array.from({ length: 9 }, (_, i) => [-1300, 0, 160 - i * 40]);
  const existing = new Set(doc.objects.map(item => item.id));
  doc = excavateRoute(doc, { kind: 'tunnel', points: borePoints, width: HARBOR_LOOP_ROAD_WIDTH, height: HARBOR_LOOP_TUNNEL.clearance, depth: 6, resolution: 3, rails: false, waterfall: false }).doc;
  doc.objects = doc.objects.filter(item => existing.has(item.id) || item.piece !== 'excavated-road');
  for (const item of doc.objects) if (!existing.has(item.id)) {
    item.id = item.id.replace(/^route-\d+-/, 'headland-shell-'); item.name = item.piece === 'excavated-tunnel-roof' ? 'Headland tunnel · roof' : 'Headland tunnel · wall'; headland.add(item.id);
  }
  // Sloped rock skirts share the physical surface of their visible prism. Add
  // them after the bore so the carve tool only handles the supported box core.
  for (const side of [-1, 1]) {
    const slope = add(`headland-slope-${side}`, 'Headland rock shoulder', 'harbor-rock-slope', [-1300 + side * 230, SHORE_TOP, 0], [280, 38, 160], '#6f7c63', true, side * 90);
    slope.parts = [{ shape: 'wedge', position: [0, .5, 0], size: [1, 1, 1] }];
    headland.add(slope.id);
  }

  for (const section of harborLoopCourseSections) {
    const roads = roadRibbonFromCurve(section.id, section.name, section.curve, { width: HARBOR_LOOP_ROAD_WIDTH });
    doc.objects.push(...roads);
    if (!section.offshore) for (const item of roads) (section.tunnel || section.id.startsWith('west-') ? headland : district).add(item.id);
    // Sparse painted center dashes make the two-way route readable at driving
    // scale. They have no collision and follow the same elevation/tangent.
    const marks = Math.floor(section.length / 36);
    for (let i = 0; i < marks; i++) {
      const p = section.curve.point((i + .5) / marks), d = section.curve.tangent((i + .5) / marks);
      const rise = 6 * d[1] / Math.hypot(d[0], d[2]), scale = Math.max(.02, Math.abs(rise) / 4);
      const stripe = add(`${section.id}-paint-${i}`, 'Road center marking', 'road-marking', [p[0], p[1] + .008, p[2]], [6, scale, .2], '#e2d5a6', false, -Math.atan2(d[2], d[0]) * 180 / Math.PI);
      stripe.parts = [{ shape: 'box', position: [0, .01 / scale, 0], size: [1, .02 / scale, 1], rise: rise / scale, solid: false }];
    }
  }
  const railing = (id: string, curve: RoadCurve, length: number, from = 0, to = 1) => {
    const count = Math.ceil(length * (to - from) / 3.5);
    for (let i = 0; i < count; i++) for (const side of [-1, 1]) {
      const edge = (t: number): V3 => {
        const p = curve.point(t), d = curve.tangent(t), span = Math.hypot(d[0], d[2]);
        return [p[0] + side * d[2] / span * 8.65, p[1], p[2] - side * d[0] / span * 8.65];
      };
      const a = edge(from + (to - from) * i / count), b = edge(from + (to - from) * (i + 1) / count);
      doc.objects.push(guardrail(`${id}-${side}-${i}`, a[0], a[2], b[0], b[2], (a[1] + b[1]) / 2, b[1] - a[1]));
    }
  };
  railing('high-bridge-rail', harborLoopBridgeCurve, 650 * Math.PI);
  railing('river-viaduct-rail', harborLoopRiverViaduct, 700, .25, .75);
  // The central 500 m wide shipping channel has no piers. Native-scale boats
  // can pass beneath the crown; the docked carrier stays in the eastern bay.
  for (const t of [.06, .15, .24, .33, .67, .76, .85, .94]) {
    const p = harborLoopBridgeCurve.point(t);
    add(`high-bridge-pier-${Math.round(t * 100)}`, 'High bridge · support pier', 'harbor-column', [p[0], SEABED, p[2]], [6, p[1] - .4 - SEABED, 8], '#a7a695');
  }
  for (const t of [.15, .30, .70, .85]) {
    const p = harborLoopRiverViaduct.point(t);
    add(`river-viaduct-pier-${Math.round(t * 100)}`, 'River viaduct · support pier', 'harbor-column', [p[0], SHORE_TOP, p[2]], [5, p[1] - .4 - SHORE_TOP, 6], '#a7a695');
  }

  // A clear apron marks a future flight test origin without adding buildings.
  const pad = add('harbor-helipad', 'Coast test helipad', 'harbor-forecourt', [-600, SHORE_TOP, -1050], [42, .37, 42], '#68736b'); district.add(pad.id);
  for (const x of [-7, 7]) add(`helipad-mark-${x}`, 'Helipad H', 'harbor-marking', [-600 + x, .122, -1050], [2, .025, 20], '#e5dfbd', false);
  add('helipad-mark-cross', 'Helipad H', 'harbor-marking', [-600, .122, -1050], [16, .025, 2], '#e5dfbd', false);
  const deck = pieceById(CARRIER)!;
  const carrier = add('harbor-loop-carrier', 'Offshore carrier · static test deck', CARRIER, [1430, 6, 0], [...deck.size] as V3, deck.color);
  carrier.parts = structuredClone(deck.parts);
  add('harbor-loop-carrier-hull', 'Carrier · static keel proxy', 'harbor-carrier-hull', [1430, -18, 0], [42, 20, 280], '#44545b');
  for (const berth of HARBOR_LOOP_NAVAL_BERTHS)
    add(berth.id, berth.id === 'naval-berth-red' ? 'Red naval berth' : 'Blue naval berth', 'naval-berth', [...berth.position] as V3, [12, .04, 24], '#40b9d9', false, berth.yaw);
  doc.spawns = Array.from({ length: 8 }, (_, i) => ({ id: `spawn-${i < 4 ? 'red' : 'blue'}-${i % 4 + 1}`, team: i < 4 ? 'red' : 'blue', position: [-1030 + (i % 4) * 12, 0, i < 4 ? -654 : -646], yaw: 90 }));
  coastalTerrain(doc.objects);

  // Preserve the earlier scope IDs as empty parcels: old projects keep their
  // saved geometry, while a new city foundation starts with no buildings.
  const groups: LayoutGroup[] = [
    { id: 'harbor-district', name: 'Harbor district', kind: 'district', parentId: null, objectIds: [...district], bounds: { min: [-1930, SEABED, -1500], max: [600, 70, 700] } },
    { id: 'headland-district', name: 'Headland ridge', kind: 'district', parentId: null, objectIds: [...headland], bounds: { min: [-1700, 0, -500], max: [-980, 120, 500] } },
    { id: 'lakeside-district', name: 'Lake and river district', kind: 'district', parentId: null, objectIds: [...lakeside], bounds: { min: [-1700, SEABED, 700], max: [350, 30, 1500] } },
    { id: 'workshop-block', name: 'Harbor workshop block', kind: 'block', parentId: 'harbor-district', objectIds: [], bounds: { min: [-470, 0, -380], max: [-335, 24, -260] } },
    { id: 'harbor-workshop', name: 'Harbor workshop', kind: 'building', parentId: 'workshop-block', objectIds: [], bounds: { min: [-404, 0, -337], max: [-356, 16, -307] } },
    { id: 'harbor-empty-block', name: 'Empty harbor block', kind: 'block', parentId: 'harbor-district', objectIds: [], bounds: { min: [-1050, 0, -550], max: [-750, 40, -250] } },
    { id: 'harbor-downtown-block', name: 'Downtown waterfront', kind: 'block', parentId: 'harbor-district', objectIds: [], bounds: { min: [-1150, 0, 220], max: [-650, 70, 560] } },
    { id: 'harbor-south-block', name: 'South coast blocks', kind: 'block', parentId: 'harbor-district', objectIds: [], bounds: { min: [-1000, 0, -1250], max: [-180, 40, -780] } },
    { id: 'lake-west-block', name: 'Lake west shore', kind: 'block', parentId: 'lakeside-district', objectIds: [], bounds: { min: [-1500, 0, 780], max: [-1300, 32, 1140] } },
    { id: 'lake-north-block', name: 'Lake north shore', kind: 'block', parentId: 'lakeside-district', objectIds: [], bounds: { min: [-1050, 0, 1280], max: [-550, 32, 1440] } },
  ];
  return parseLayout({ ...doc, groups });
}

export function harborLoopMap(): MapDocument {
  return parseMapText(mapExport({
    schema_version: 2, map_id: HARBOR_LOOP_ID, sky: 'foggy_day',
    coordinate_system: { units: 'meters', up_axis: 'y', forward_axis: '+z' },
    cell: [HARBOR_LOOP_WATER_SPAN + 32, HARBOR_LOOP_WATER_SPAN + 32], surface: { road_y: 0 },
    layout: { kind: 'fixed_grid', origin: [0, 0], size: [1, 1] }, visuals: [], roads: [], buildings: [], authored_layout: harborLoop(),
    metadata: { name: 'Harbor Loop', description: '4.1 km coastal test envelope: empty city land, tidal lake and river, 6.2 km driving loop, 2 km high bridge, mountain tunnel and offshore carrier. Flight controller pending.' },
  }));
}
