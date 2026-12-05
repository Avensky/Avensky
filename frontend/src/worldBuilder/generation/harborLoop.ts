import { rebuildRails } from "../fences/rebuildRails.ts";
import { emptyLayout, pieceById, type LayoutGroup, type LayoutObject, type V3, type WorldLayout } from '../document/layoutDocument.ts';
import { mapExport, parseMapText, type MapDocument } from '../document/mapDocument.ts';
import { addHarborOverlook } from './harborOverlook.ts';
import { coastalTerrain } from './coastalTerrain.ts';
import { colliderBox, excavateRoute } from './excavation.ts';
import { excavationRun } from './excavationProfile.ts';
import { CARRIER, guardrailRun } from './harborPieces.ts';

export const HARBOR_LOOP_ID = 'harbor_loop';
export const HARBOR_LOOP_WATER_SPAN = 3072;
export const HARBOR_LOOP_SEA_LEVEL = -8;
export const HARBOR_LOOP_BRIDGE_HEIGHT = 32;
const SHORE_TOP = -.25;
export const HARBOR_LOOP_NAVAL_BERTHS = [
  { id: 'naval-berth-red', position: [420, HARBOR_LOOP_SEA_LEVEL, -420] as V3, yaw: 0 },
  { id: 'naval-berth-blue', position: [420, HARBOR_LOOP_SEA_LEVEL, 420] as V3, yaw: 180 },
];
const radians = Math.PI / 180;
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (x: number, y: number, z: number): V3 => [round(x), round(y), round(z)];
function line(a: V3, b: V3, step = 28): V3[] {
  const count = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / step);
  return Array.from({ length: count + 1 }, (_, i) => point(...a.map((n, axis) => n + (b[axis] - n) * i / count) as V3));
}
function corner(x: number, z: number, from: number, to: number): V3[] {
  return Array.from({ length: 7 }, (_, i) => {
    const angle = (from + (to - from) * i / 6) * radians;
    return point(x + 50 * Math.cos(angle), 0, z + 50 * Math.sin(angle));
  });
}
/** Sampled centerlines, not a render-only spline: each sample has real slab collision. */
export function harborLoopBridgePath(): V3[] {
  return Array.from({ length: 49 }, (_, i) => {
    const t = i / 48, angle = Math.PI * (t - .5);
    return point(140 + 180 * Math.cos(angle), HARBOR_LOOP_BRIDGE_HEIGHT * Math.sin(Math.PI * t) ** 2, 270 * Math.sin(angle));
  });
}

/** Exact straight joins need no overlapping top faces. Keep the object-sized
 * centerline metadata, and trim only the physical/rendered box part. Curved
 * and graded joints keep the excavation system's conservative tire support. */
function trimStraightJoints(objects: LayoutObject[]) {
  const flat = objects.filter(item => item.piece === 'excavated-road' && !item.parts[0]?.rise)
    .map(item => ({ item, run: excavationRun(item)! }));
  const same = (a: V3, b: V3) => Math.hypot(...a.map((n, i) => n - b[i]) as V3) < 1e-5;
  for (const { item, run } of flat) {
    const dx = run.b[0] - run.a[0], dz = run.b[2] - run.a[2], length = Math.hypot(dx, dz);
    const joined = (end: V3) => flat.some(other => {
      if (other.item === item || (!same(end, other.run.a) && !same(end, other.run.b))) return false;
      const ox = other.run.b[0] - other.run.a[0], oz = other.run.b[2] - other.run.a[2];
      return Math.abs(dx * oz - dz * ox) / length / Math.hypot(ox, oz) < 1e-6;
    });
    const start = joined(run.a), end = joined(run.b);
    if (!start && !end) continue;
    for (const suffix of ['floor', 'roof', 'wall-left', 'wall-right']) {
      const section = objects.find(o => o.id === item.id.replace(/floor$/, suffix));
      if (!section || section.parts.length !== 1 || section.parts[0].rise) continue;
      const extra = Math.max(0, (section.size[2] - length) / 2), part = section.parts[0];
      const before = start ? extra : 0, after = end ? extra : 0;
      part.size[2] = (section.size[2] - before - after) / section.size[2];
      part.position[2] = (before - after) / 2 / section.size[2];
    }
  }
}

/** Sparse, editable geometry. No repeated city tile or invisible floor spans the sea. */
export function harborLoop(): WorldLayout {
  let doc: WorldLayout = { ...emptyLayout(HARBOR_LOOP_ID), title: 'Harbor Loop', base: 'replace', ground: false, repeat: false, objects: [], spawns: [] };
  const district = new Set<string>(), workshop = new Set<string>(), block = new Set<string>();
  const add = (id: string, name: string, piece: string, position: V3, size: V3, color: string, solid = true, yaw = 0) => {
    const item = colliderBox(id, piece, position, size, color, yaw, solid);
    item.name = name; doc.objects.push(item); return item;
  };
  const land = (id: string, x: number, z: number, width: number, depth: number) => {
    district.add(id);
    return add(id, 'Harbor shoreline', 'coastal-land', [x, -16, z], [width, 16 + SHORE_TOP, depth], '#69766b');
  };
  // Six by six 512 m tiles preserve the per-object size limit. These 36 simple
  // water surfaces enlarge navigable space without populating nine square km.
  for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++)
    add(`sea-${x}-${z}`, 'Open harbor water', 'coastal-water-visual', [-1280 + x * 512, HARBOR_LOOP_SEA_LEVEL - .04, -1280 + z * 512], [512, .04, 512], '#296a79', false);
  land('shore-west-south', -450, -175, 340, 350);
  land('shore-west-north', -450, 175, 340, 350);
  land('shore-south', -30, -270, 500, 160);
  land('shore-north', -30, 270, 500, 160);

  // The western return passes through a real, conservatively carved hill.
  const hill = add('headland-hill', 'Headland tunnel hill', 'mountain-harbor-loop', [-540, SHORE_TOP, 0], [120, 54, 124], '#687864');
  hill.parts = [
    { shape: 'box', position: [0, .17, 0], size: [1, .34, 1] },
    { shape: 'box', position: [0, .49, 0], size: [.8, .3, .82] },
    { shape: 'box', position: [0, .82, 0], size: [.46, .36, .52] },
  ];
  district.add(hill.id);

  const path = (prefix: string, name: string, points: V3[], tunnel = false, inDistrict = true) => {
    // Keep each invocation below the existing 384 m excavation operation cap.
    let start = 0, batch = 0;
    while (start < points.length - 1) {
      let end = start + 1, length = Math.hypot(points[end][0] - points[start][0], points[end][2] - points[start][2]);
      while (end + 1 < points.length) {
        const next = Math.hypot(points[end + 1][0] - points[end][0], points[end + 1][2] - points[end][2]);
        if (length + next > 360) break;
        length += next; end++;
      }
      const oldIds = new Set(doc.objects.map(o => o.id));
      doc = excavateRoute(doc, { kind: tunnel ? 'tunnel' : 'road', points: points.slice(start, end + 1), width: 18, height: 8, depth: 6, resolution: 3, rails: false, waterfall: false }).doc;
      for (const item of doc.objects) if (!oldIds.has(item.id)) {
        item.id = `${prefix}-${batch}-${item.id.replace(/^route-\d+-/, '')}`;
        item.name = name + (item.piece === 'excavated-road' ? ' · deck' : item.piece === 'excavated-tunnel-roof' ? ' · roof' : ' · wall');
        if (inDistrict) district.add(item.id);
      }
      start = end; batch++;
    }
  };
  path('south-avenue', 'South shoreline avenue', line([140, 0, -270], [-490, 0, -270]));
  path('south-bend', 'South return bend', corner(-490, -220, -90, -180));
  path('west-south', 'Western return', line([-540, 0, -220], [-540, 0, -80]));
  path('headland-tunnel', 'Headland tunnel', line([-540, 0, -80], [-540, 0, 80], 40), true);
  path('west-north', 'Western return', line([-540, 0, 80], [-540, 0, 220]));
  path('north-bend', 'North return bend', corner(-490, 220, 180, 90));
  path('north-avenue', 'North shoreline avenue', line([-490, 0, 270], [140, 0, 270]));

  const bridge = harborLoopBridgePath();
  path('high-bridge', 'Curved harbor high bridge', bridge, false, false);
  for (let i = 1; i < bridge.length; i++) {
    const a = bridge[i - 1], b = bridge[i], dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
    for (const side of [-1, 1]) {
      const offset = side * 10.65, x = dz / length * offset, z = -dx / length * offset;
      doc.objects.push(...guardrailRun(`bridge-rail-${i}-${side < 0 ? 'in' : 'out'}`, a[0] + x, a[2] + z, b[0] + x, b[2] + z, (a[1] + b[1]) / 2, b[1] - a[1]));
    }
  }
  // Keep a 250 m wide central passage completely free of bridge supports.
  for (const i of [6, 12, 16, 32, 36, 42]) {
    const [x, y, z] = bridge[i];
    add(`bridge-pier-${i}`, 'High bridge support', 'harbor-column', [x, -60.04, z], [5, y + 59.54, 6], '#879493');
  }

  // A native-sized block, with separate shell pieces and open service bays.
  // A plain authored parking surface, not a road GLB stretched across the bays.
  // The forecourt and floor meet at z=-307 without coplanar overlapping tops.
  const slab = add('workshop-apron', 'Workshop forecourt', 'harbor-forecourt', [-380, SHORE_TOP, -294.5], [78, .12 - SHORE_TOP, 25], '#68716d');
  block.add(slab.id);
  path('workshop-access', 'Workshop approach', [[-380, 0, -270], [-380, .12, -282]], false, false);
  for (const item of doc.objects) if (item.id.startsWith('workshop-access-')) block.add(item.id);
  const shell = (id: string, name: string, position: V3, size: V3, color = '#c6b89a', solid = true) => {
    const item = add(id, name, 'harbor-workshop-shell', position, size, color, solid); workshop.add(id); return item;
  };
  shell('workshop-floor', 'Workshop floor', [-380, SHORE_TOP, -322], [48, .12 - SHORE_TOP, 30], '#8c9390');
  shell('workshop-back', 'Workshop back wall', [-380, .12, -336.5], [48, 7.3, 1], '#b3ab95');
  shell('workshop-west', 'Workshop west wall', [-403.5, .12, -322], [1, 7.3, 30]);
  shell('workshop-east', 'Workshop east wall', [-356.5, .12, -322], [1, 7.3, 30]);
  shell('workshop-roof', 'Workshop roof', [-380, 7.42, -322], [49, .5, 31], '#545e60');
  for (const x of [-403, -395, -387, -379, -371, -363, -357])
    shell(`workshop-front-${Math.abs(x)}`, 'Workshop bay pillar', [x, .12, -307.5], [2, 5, 1]);
  shell('workshop-lintel', 'Workshop bay lintel', [-380, 5.12, -307.5], [48, 2.3, 1]);
  shell('workshop-sign', 'Harbor workshop fascia', [-380, 5.5, -306.93], [24, 1.1, .12], '#cd9550', false);
  for (const x of [-399, -391, -383, -375, -367]) {
    const id = `workshop-bay-line-${Math.abs(x)}`;
    block.add(id); add(id, 'Workshop parking guide', 'road-marking', [x, .125, -298], [.1, .02, 9], '#eadbb4', false);
  }
  for (const [i, x] of [-430, -452].entries()) {
    const id = `harbor-store-${i}`; block.add(id);
    add(id, i ? 'Harbor office blockout' : 'Harbor stores blockout', 'coastal-building', [x, SHORE_TOP, -319], [16, i ? 12 : 8, 24], i ? '#8e9c94' : '#ae987a');
  }
  add('harbor-quay-crane', 'Quay crane blockout', 'harbor-crane-blockout', [70, SHORE_TOP, -213], [4, 24, 4], '#be9155');
  add('harbor-crane-boom', 'Quay crane boom', 'harbor-crane-blockout', [83, 23.5 + SHORE_TOP, -213], [30, 1.2, 2], '#be9155');
  district.add('harbor-quay-crane'); district.add('harbor-crane-boom');

  const helipad = add('harbor-helipad', 'Helicopter test pad · flight controller pending', 'harbor-helipad', [-450, SHORE_TOP, 185], [42, .12 - SHORE_TOP, 42], '#626c6e');
  district.add(helipad.id);
  for (const side of [-1, 1]) {
    add(`helipad-h-${side < 0 ? 'left' : 'right'}`, 'Helipad H marking', 'road-marking', [-450 + side * 4, .125, 185], [1.1, .02, 13], '#e4d8b5', false);
    district.add(`helipad-h-${side < 0 ? 'left' : 'right'}`);
  }
  add('helipad-h-bar', 'Helipad H marking', 'road-marking', [-450, .125, 185], [8, .02, 1.1], '#e4d8b5', false); district.add('helipad-h-bar');
  path('helipad-access', 'Helipad service access', [[-450, .12, 206], [-450, 0, 270]]);
  // Along the north edge of South Shoreline Avenue. Both tops meet the
  // asphalt at zero elevation, so a driver can choose either line at speed.
  const southDeck = doc.objects.find(item => item.id.startsWith('south-avenue-') && item.piece === 'excavated-road')!;
  const trailCenterZ = southDeck.position[2] + southDeck.size[0] / 2 + 10;
  for (const [index, piece] of ['terrain-sand', 'terrain-mud'].entries()) {
    const template = pieceById(piece)!;
    const strip = add('south-' + piece, template.label, piece,
      [-289 + index * 90, SHORE_TOP, trailCenterZ], [90, -SHORE_TOP, 20], template.color);
    district.add(strip.id);
  }
  trimStraightJoints(doc.objects);
  addHarborOverlook(doc);
  for (const o of doc.objects) if (o.id.startsWith('overlook-')) district.add(o.id);

  // A fixed anchorage west of the headland, clear of both launch routes.
  // The visual and the stepped marine collision proxy share one editable transform.
  const liner = add('headland-liner', 'Passenger liner · west anchorage', 'harbor-liner',
    [-855, HARBOR_LOOP_SEA_LEVEL - 6, -24], [34, 56, 204], '#dddeda', true, -12);
  const section = (width: number, bottom: number, top: number, aft: number, fore: number) => ({
    shape: 'box' as const,
    position: [0, (bottom + top) / 112, (aft + fore) / 408] as V3,
    size: [width / 34, (top - bottom) / 56, (fore - aft) / 204] as V3,
  });
  liner.parts = [
    section(26, 0, 18, -100, -87), section(32, 0, 18, -87, 65),
    section(27, 0, 18, 65, 80), section(17, 0, 18, 80, 93), section(7, 0, 18, 93, 102),
    section(28, 18, 35, -86, 74), section(25, 35, 40, -64, 67),
    section(10, 40, 53, -44.5, -29.5), section(25, 40, 42.45, 44, 68),
  ];

  const carrier = pieceById(CARRIER)!;
  doc.objects.push({ id: 'harbor-loop-carrier', name: 'Big E · static offshore test deck', piece: CARRIER, position: [650, 6, 0], size: [...carrier.size], yaw: 0, color: carrier.color, solid: true, locked: false, parts: structuredClone(carrier.parts) });
  // The existing prefab owns the flight deck. Its shallow deck boxes are not
  // a watertight hull; this separate static proxy keeps boats out of its keel.
  add('harbor-loop-carrier-hull', 'Static carrier hull collision proxy', 'harbor-carrier-hull', [650, -18, 0], [42, 20, 280], '#52626b');
  for (const berth of HARBOR_LOOP_NAVAL_BERTHS) {
    const marker = add(berth.id, berth.id.endsWith('red') ? 'South naval launch berth' : 'North naval launch berth', 'naval-berth', [...berth.position], [12, .04, 24], '#60b6b0', false, berth.yaw);
    marker.parts[0].solid = false;
  }
  for (const team of ['red', 'blue'] as const) for (let i = 0; i < 4; i++)
    doc.spawns!.push({ id: `spawn-${team}-${i + 1}`, team, position: [-410 + i * 12, 0, team === 'red' ? -274 : -266], yaw: 90 });
  coastalTerrain(doc.objects);

  const groups: LayoutGroup[] = [
    { id: 'harbor-district', name: 'Harbor district', kind: 'district', parentId: null, objectIds: [...district], bounds: { min: [-634, -60.04, -350], max: [220, 60, 350] } },
    { id: 'workshop-block', name: 'Harbor workshop block', kind: 'block', parentId: 'harbor-district', objectIds: [...block], bounds: { min: [-470, 0, -345], max: [-335, 16, -260] } },
    { id: 'harbor-workshop', name: 'Harbor workshop', kind: 'building', parentId: 'workshop-block', objectIds: [...workshop] },
    { id: 'harbor-empty-block', name: 'Empty harbor block', kind: 'block', parentId: 'harbor-district', objectIds: [], bounds: { min: [-230, 0, 285], max: [-130, 24, 340] } },
  ];
  return rebuildRails({ ...doc, groups }).doc;
}

/** Installable source and a local-project template share this exact document. */
export function harborLoopMap(): MapDocument {
  return parseMapText(mapExport({
    schema_version: 2, map_id: HARBOR_LOOP_ID, sky: 'foggy_day',
    coordinate_system: { units: 'meters', up_axis: 'y', forward_axis: '+z' },
    cell: [HARBOR_LOOP_WATER_SPAN + 32, HARBOR_LOOP_WATER_SPAN + 32], surface: { road_y: 0 },
    layout: { kind: 'fixed_grid', origin: [0, 0], size: [1, 1] },
    visuals: [], roads: [], buildings: [], authored_layout: harborLoop(),
    metadata: { name: 'Harbor Loop', description: '3.07 km open-water test envelope with a coastal overlook, anchored passenger liner, high bridge, loose-surface trails, workshop and static carrier deck. Helicopter flight controller pending.' },
  }));
}
