import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  harborLoopMap, harborLoopBridgePath, harborLoopBridgeCurve, harborLoopCoursePath, harborLoopCourseSections,
  harborLoopRiverPath, HARBOR_LOOP_SEA_LEVEL, HARBOR_LOOP_WATER_SPAN, HARBOR_LOOP_BRIDGE_HEIGHT,
  HARBOR_LOOP_LAKE, HARBOR_LOOP_TUNNEL, HARBOR_LOOP_NAVAL_BERTHS,
} from '../src/worldBuilder/generation/harborLoop.ts';
import { waterSurfaceAt } from '../src/worldBuilder/generation/waterRegions.ts';
import { roadWorldSections } from '../src/worldBuilder/roads/parametricRoad.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { mapExport, parseMapText } from '../src/worldBuilder/document/mapDocument.ts';
import { pieceById, parseLayoutText, layoutJSON } from '../src/worldBuilder/document/layoutDocument.ts';
import { scopeObjects } from '../src/worldBuilder/document/layoutScopes.ts';

const source = harborLoopMap(), layout = source.authored_layout;
const distance = (a, b) => Math.hypot(...a.map((n, i) => n - b[i]));

// Independent point-in-solid checks against explicit parts and the actual road
// triangles. A strip-height interpolation cannot accidentally approve a road
// with a missing side of its drivable cross-section.
const bands = new Map();
const insert = shape => {
  for (let x = Math.floor(shape.minX / 32); x <= Math.floor(shape.maxX / 32); x++)
    for (let z = Math.floor(shape.minZ / 32); z <= Math.floor(shape.maxZ / 32); z++) {
      const key = `${x},${z}`, list = bands.get(key) ?? []; list.push(shape); bands.set(key, list);
    }
};
for (const item of layout.objects) {
  if (!item.solid) continue;
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  for (const part of item.parts) {
    if (part.solid === false) continue;
    const half = part.size.map((n, i) => n * item.size[i] / 2);
    const offset = part.position.map((n, i) => n * item.size[i]);
    const x = item.position[0] + c * offset[0] + s * offset[2], z = item.position[2] - s * offset[0] + c * offset[2];
    const ex = Math.abs(c) * half[0] + Math.abs(s) * half[2], ez = Math.abs(s) * half[0] + Math.abs(c) * half[2];
    insert({ minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, contains: ([px, py, pz], epsilon) => {
      const dx = px - x, dz = pz - z;
      const q = [c * dx - s * dz, py - item.position[1] - offset[1], s * dx + c * dz];
      q[1] -= (part.rise ?? 0) * item.size[1] * q[0] / (2 * half[0]);
      if (!q.every((n, i) => Math.abs(n) <= half[i] + epsilon)) return false;
      if (part.shape === 'wedge') return q[1] <= -q[2] / half[2] * half[1] + epsilon;
      if (part.shape === 'deck') return q[1] <= -q[2] / half[2] * half[1] + epsilon && q[1] >= -q[2] / half[2] * half[1] - .2 * half[1] - epsilon;
      return true;
    } });
  }
  const stations = roadWorldSections(item);
  for (let i = 1; i < stations.length; i++) {
    const [a, b] = stations[i - 1], [c, d] = stations[i];
    for (const vertices of [[a, c, b], [b, c, d]]) {
      const [p, q, r] = vertices, thickness = item.roadSurface.thickness * item.size[1];
      const divisor = (q[2] - r[2]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[2] - r[2]);
      insert({ minX: Math.min(...vertices.map(v => v[0])), maxX: Math.max(...vertices.map(v => v[0])), minZ: Math.min(...vertices.map(v => v[2])), maxZ: Math.max(...vertices.map(v => v[2])), contains: ([x, y, z], epsilon) => {
        const u = ((q[2] - r[2]) * (x - r[0]) + (r[0] - q[0]) * (z - r[2])) / divisor;
        const v = ((r[2] - p[2]) * (x - r[0]) + (p[0] - r[0]) * (z - r[2])) / divisor, w = 1 - u - v;
        if (Math.min(u, v, w) < -1e-7) return false;
        const top = u * p[1] + v * q[1] + w * r[1];
        return y <= top + epsilon && y >= top - thickness - epsilon;
      } });
    }
  }
}
const solidAt = (p, includeBoundary = false) => (bands.get(`${Math.floor(p[0] / 32)},${Math.floor(p[2] / 32)}`) ?? [])
  .some(shape => shape.contains(p, includeBoundary ? 1e-5 : -1e-7));

test('Harbor Loop is a deterministic installed source inside existing editor budgets', () => {
  const installed = parseMapText(readFileSync(new URL('../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json', import.meta.url), 'utf8'));
  assert.deepEqual(installed, source);
  assert.deepEqual(harborLoopMap(), source);
  assert.deepEqual(parseMapText(mapExport(source)), source);
  assert.deepEqual(parseLayoutText(layoutJSON(layout)), layout);
  assert.equal(source.map_id, 'harbor_loop');
  assert.equal(source.quickplay, undefined, 'a terrain authoring course does not enter competitive rotation');
  assert.equal(layout.base, 'replace'); assert.equal(layout.ground, false); assert.equal(layout.repeat, false);
  assert.deepEqual(source.layout, { kind: 'fixed_grid', origin: [0, 0], size: [1, 1] });
  assert.deepEqual(source.cell, [HARBOR_LOOP_WATER_SPAN + 32, HARBOR_LOOP_WATER_SPAN + 32]);
  assert(source.cell.every(n => n <= 5000), 'retain the live-editor 5 km cell limit');
  assert(layout.objects.length <= 1800 && layout.objects.length <= 2048, 'retain room for future buildings');
  assert(layout.objects.reduce((n, item) => n + item.parts.length, 0) < 8000);
  assert.equal(source.roads.length + source.buildings.length, 0);
  assert(Buffer.byteLength(JSON.stringify(source)) < 1.6 * 1024 * 1024, 'headroom below the live-editor 2 MiB budget');
  assert(layout.objects.every(o => o.size.every(n => n <= 512)));
  const roadStations = layout.objects.reduce((n, o) => n + (o.roadSurface?.sections.length ?? 0), 0);
  assert(roadStations < 4500, 'a compact road surface budget independent of the part count');
  assert(!layout.objects.some(o => /building|workshop-floor|workshop-roof/.test(o.piece + '/' + o.id)), 'the new template is a land and water foundation');
});

test('the larger coast contains a real lake, connected river and deep carrier water', () => {
  const waters = layout.objects.filter(o => o.piece === 'coastal-water-visual');
  assert.equal(waters.length, 64);
  assert(waters.every(o => !o.solid && o.parts.every(p => p.solid === false)));
  assert.equal(layout.objects.filter(o => o.piece === 'harbor-seabed').length, 64);
  const [lx, lz] = HARBOR_LOOP_LAKE.center;
  const wet = [[-2040, -2040], [-2040, 2040], [2040, -2040], [2040, 2040], [0, 0], [1900, 0], [lx, lz], ...HARBOR_LOOP_NAVAL_BERTHS.map(b => [b.position[0], b.position[2]])];
  for (const p of harborLoopRiverPath()) wet.push([p[0], p[2]]);
  for (const [x, z] of wet) {
    assert(Math.abs(waterSurfaceAt(layout.objects, x, z) - HARBOR_LOOP_SEA_LEVEL) < 1e-8);
    assert(!solidAt([x, -8, z]), `open water at ${x},${z}`);
    assert(!solidAt([x, -40, z]), `deep water at ${x},${z}`);
    assert(solidAt([x + .001, -60.5, z + .001]), `explicit seabed at ${x},${z}`);
  }
  // Check cross-sections as well as centerlines: these are navigable holes,
  // not thin strips of blue exposed between large invisible land colliders.
  for (let z = 850; z <= 1150; z += 30) for (let x = -1100; x <= -700; x += 40)
    assert(!solidAt([x, -8, z]), `lake interior at ${x},${z}`);
  const river = harborLoopRiverPath();
  for (let i = 1; i < river.length - 1; i += 3) {
    const p = river[i], d = [river[i + 1][0] - river[i - 1][0], river[i + 1][2] - river[i - 1][2]], len = Math.hypot(...d);
    for (const side of [-30, 30]) assert(!solidAt([p[0] + d[1] / len * side, -8, p[2] - d[0] / len * side]), 'broad river channel');
  }
  for (const [x, z] of [[-900, -1000], [-900, 400], [-1500, 800], [-400, -350]]) {
    assert(solidAt([x, -1, z]), 'city land has solid foundations');
    assert(!solidAt([x, 1.5, z]), 'future city districts start with empty buildable land');
  }
  assert.equal(waterSurfaceAt(layout.objects, 2050, 0), null);
  assert.deepEqual(layout.objects.find(o => o.id === 'harbor-loop-carrier').size, pieceById('big-e-docked').size);
  assert(solidAt([1430, -8, 0]), 'static hull proxy excludes boats from the carrier keel');
  for (const berth of HARBOR_LOOP_NAVAL_BERTHS) for (const x of [-45, 0, 45]) for (const z of [-160, 0, 160])
    assert(!solidAt([berth.position[0] + x, -8, berth.position[2] + z]), 'native scale vessel footprint has clear water');
  for (const z of [-1600, -800, 0, 800, 1600]) assert(!solidAt([1800, 80, z]), 'clear future flight approach, not an implemented flight controller');
});

test('the full two-way course has continuous width, position, tangent and gentle grades', () => {
  const bridge = harborLoopBridgePath();
  assert(Math.max(...bridge.map(p => p[1])) > HARBOR_LOOP_BRIDGE_HEIGHT - .01);
  const course = harborLoopCoursePath(5), length = course.slice(1).reduce((n, p, i) => n + distance(p, course[i]), 0);
  assert(length > 6200 && length < 6250, 'a complete city scale driving loop');
  assert(distance(course[0], course.at(-1)) < 1e-6);
  for (let i = 0; i < harborLoopCourseSections.length; i++) {
    const current = harborLoopCourseSections[i], next = harborLoopCourseSections[(i + 1) % harborLoopCourseSections.length];
    assert(distance(current.curve.point(1), next.curve.point(0)) < 1e-6, `shared centerline seam at ${current.id}`);
    const a = current.curve.tangent(1), b = next.curve.tangent(0);
    assert(a.reduce((n, p, i) => n + p * b[i], 0) / Math.hypot(...a) / Math.hypot(...b) > 1 - 1e-10, `matching tangent at ${current.id}`);
    for (let t = 0; t <= 1.00001; t += 1 / Math.ceil(current.length / 6)) {
      const p = current.curve.point(Math.min(1, t)), d = current.curve.tangent(Math.min(1, t)), span = Math.hypot(d[0], d[2]);
      assert(Math.abs(d[1]) / span <= .080001, `grade <=8% along ${current.id}`);
      for (const side of [-7, -1, 1, 7]) {
        const x = p[0] + d[2] / span * side, z = p[2] - d[0] / span * side;
        assert(solidAt([x, p[1] - .1, z], true), `tire support across ${current.id} at ${t}, offset ${side}`);
        assert(!solidAt([x, p[1] + 1.5, z]), `vehicle clearance along ${current.id} at ${t}, offset ${side}`);
      }
    }
  }
  const roads = layout.objects.filter(o => o.roadSurface);
  assert(roads.every(o => o.parts.length === 0), 'the deck uses its welded mesh without duplicate cuboid tops');
  const lanes = buildDrivingMap(layout.objects).lanes;
  const starts = lanes.flatMap((lane, i) => lane.road === 'high-bridge-0' ? [i] : []).slice(0, 2);
  assert.equal(starts.length, 2);
  for (const start of starts) {
    const reachable = new Set(), queue = [...lanes[start].next];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i]; if (reachable.has(id)) continue;
      reachable.add(id); queue.push(...lanes[id].next);
    }
    assert(reachable.has(start), 'both directed lane paths complete a lap');
    const reachedRoads = new Set([...reachable].map(i => lanes[i].road));
    for (const road of roads) assert(reachedRoads.has(road.id), `both directions reach ${road.id}`);
  }
});

test('the high bridge keeps an unobstructed shipping channel and supported approaches', () => {
  for (let x = -300; x <= 1250; x += 25) for (const z of [-200, 0, 200]) for (const y of [-10, -8, 0, 24])
    assert(!solidAt([x, y, z]), `clear central water passage at ${x},${y},${z}`);
  for (const t of [0, .25, .5, .75, 1]) {
    const p = harborLoopBridgeCurve.point(t);
    assert(solidAt([p[0], p[1] - .1, p[2]], true), 'bridge deck physical support');
  }
  assert(layout.objects.filter(o => o.id.startsWith('high-bridge-pier-')).every(o => Math.abs(o.position[2]) > 250));
  assert.equal(harborLoopBridgeCurve.point(.5)[1] - .4 - HARBOR_LOOP_SEA_LEVEL, 59.6, 'crown water-to-deck clearance');
});

test('spawns and tunnel are usable, and empty building scopes survive without placeholder buildings', () => {
  for (const spawn of layout.spawns) {
    const [x, y, z] = spawn.position;
    for (const side of [-1, 1]) for (const end of [-2, 2]) assert(solidAt([x + end, y - .1, z + side]), 'four-wheel spawn support');
    assert(!solidAt([x, y + 1.5, z]), 'unobstructed road spawn');
  }
  for (let z = HARBOR_LOOP_TUNNEL.from + 1; z < HARBOR_LOOP_TUNNEL.to; z += 4) for (const side of [-7, 0, 7]) {
    const x = HARBOR_LOOP_TUNNEL.x + side;
    assert(solidAt([x, -.1, z]));
    assert(!solidAt([x, 3, z]), 'the bore is physically cut from the mountain');
    assert(solidAt([x, 8.3, z]), 'the tunnel keeps a real roof');
  }
  assert(Math.max(...layout.objects.filter(o => o.id === 'headland-hill').map(o => o.position[1] + o.size[1])) > 110);
  for (const id of ['workshop-block', 'harbor-workshop', 'harbor-empty-block', 'harbor-downtown-block', 'harbor-south-block', 'lake-west-block', 'lake-north-block']) {
    const group = layout.groups.find(g => g.id === id);
    assert(group?.bounds, 'empty planning scopes retain geographic focus bounds');
    assert.equal(scopeObjects(layout, id).length, 0);
  }
  assert.equal(layout.groups.find(g => g.id === 'harbor-workshop').parentId, 'workshop-block');
  assert.equal(layout.groups.find(g => g.id === 'workshop-block').parentId, 'harbor-district');
  assert(!scopeObjects(layout, 'harbor-district', { recursive: true }).some(o => o.id === 'harbor-loop-carrier'), 'offshore infrastructure stays at world scope');
});
