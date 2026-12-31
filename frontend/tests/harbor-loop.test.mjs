import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildLiner } from '../src/world/props/linerGeometry.ts';
import { harborLoopMap, harborLoopBridgePath, HARBOR_LOOP_SEA_LEVEL, HARBOR_LOOP_WATER_SPAN } from '../src/worldBuilder/generation/harborLoop.ts';
import { waterSurfaceAt } from '../src/worldBuilder/generation/waterRegions.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { excavationRun } from '../src/worldBuilder/generation/excavationProfile.ts';
import { mapExport, parseMapText } from '../src/worldBuilder/document/mapDocument.ts';
import { pieceById, parseLayoutText, layoutJSON } from '../src/worldBuilder/document/layoutDocument.ts';
import { scopeObjects } from '../src/worldBuilder/document/layoutScopes.ts';

const source = harborLoopMap(), layout = source.authored_layout;
// Independent containment in the exported collision boxes, including inclined
// bridge slabs. The renderer and server consume these same explicit shapes.
function occupies(item, point, includeBoundary = false) {
  if (!item.solid) return false;
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const dx = point[0] - item.position[0], dz = point[2] - item.position[2];
  const local = [c * dx - s * dz, point[1] - item.position[1], s * dx + c * dz];
  return item.parts.some(part => {
    if (part.solid === false || part.shape !== 'box') return false;
    const p = local.map((n, axis) => n - part.position[axis] * item.size[axis]);
    p[1] -= (part.rise ?? 0) * item.size[1] * p[0] / (part.size[0] * item.size[0]);
    return p.every((n, axis) => Math.abs(n) < part.size[axis] * item.size[axis] / 2 + (includeBoundary ? 1e-5 : -1e-6));
  });
}
const solidAt = p => layout.objects.some(item => occupies(item, p));
const supportAt = p => layout.objects.some(item => occupies(item, p, true));

test('Harbor Loop installs the same deterministic template and fits stricter live-editor limits', () => {
  const installed = parseMapText(readFileSync(new URL('../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json', import.meta.url), 'utf8'));
  assert.deepEqual(installed, source);
  assert.deepEqual(harborLoopMap(), source);
  assert.deepEqual(parseMapText(mapExport(source)), source);
  assert.deepEqual(parseLayoutText(layoutJSON(layout)), layout);
  assert.equal(source.map_id, 'harbor_loop');
  assert.equal(source.quickplay, undefined, 'authoring prototype does not enter competitive rotation');
  assert.equal(layout.base, 'replace'); assert.equal(layout.ground, false); assert.equal(layout.repeat, false);
  assert.deepEqual(source.layout, { kind: 'fixed_grid', origin: [0, 0], size: [1, 1] });
  assert(source.cell.every(n => n === HARBOR_LOOP_WATER_SPAN + 32 && n <= 5000));
  assert(layout.objects.length < 900 && layout.objects.length <= 2048);
  assert(layout.objects.reduce((n, item) => n + item.parts.length, 0) < 2500);
  assert.equal(source.roads.length + source.buildings.length, 0);
  assert(Buffer.byteLength(JSON.stringify(source)) < 512 * 1024);
  assert(layout.objects.every(o => o.size.every(n => n <= 512)));
});

test('the generous envelope has deep open water, dry shores and native-sized carrier geometry', () => {
  const waters = layout.objects.filter(o => o.piece === 'coastal-water-visual');
  assert.equal(waters.length, 36);
  assert(waters.every(o => !o.solid && o.parts.every(p => p.solid === false)));
  assert.equal(layout.objects.filter(o => o.piece === 'harbor-seabed').length, 36);
  for (const [x, z] of [[-1535, -1535], [-1535, 1535], [1535, -1535], [1535, 1535], [-240, 0], [420, -420], [420, 420], [1200, 0]]) {
    assert(Math.abs(waterSurfaceAt(layout.objects, x, z) - HARBOR_LOOP_SEA_LEVEL) < 1e-8);
    assert(!solidAt([x, -8, z]), `open water at ${x},${z}`);
    assert(!solidAt([x, -40, z]), `deep water at ${x},${z}`);
    assert(solidAt([x + .001, -60.5, z + .001]), `explicit seabed at ${x},${z}`);
  }
  assert.equal(waterSurfaceAt(layout.objects, 1540, 0), null);
  assert.deepEqual(layout.objects.find(o => o.id === 'harbor-loop-carrier').size, pieceById('big-e-docked').size);
  assert(solidAt([650, -8, 0]), 'static carrier keel proxy excludes boats from its visual hull');
  for (const z of [-1200, -800, -400, 0, 400, 800, 1200])
    assert(!solidAt([1000, 80, z]), 'open future flight approach is geometry, not an implemented flight controller');
});

test('the curved bridge has continuous physical tire support, a clear channel and a connected return loop', () => {
  const bridge = harborLoopBridgePath();
  assert.equal(Math.max(...bridge.map(p => p[1])), 32);
  for (let i = 1; i < bridge.length; i++) {
    const a = bridge[i - 1], b = bridge[i], length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    assert(Math.abs(b[1] - a[1]) / length < .15, 'approach grade remains below 15%');
  }
  const roads = layout.objects.filter(o => o.piece === 'excavated-road');
  for (const item of roads) {
    const { a, b } = excavationRun(item);
    for (const t of [0, .25, .5, .75, 1]) {
      const p = a.map((n, i) => n + (b[i] - n) * t);
      assert(supportAt([p[0], p[1] - .12, p[2]]), `support beneath ${item.id} at ${t}`);
      assert(!solidAt([p[0], p[1] + 1.5, p[2]]), `car clearance above ${item.id} at ${t}`);
    }
  }
  for (let x = -240; x <= 580; x += 10) for (const z of [-30, 0, 30]) for (const y of [-10, 0, 16])
    assert(!solidAt([x, y, z]), `water passage below the high bridge at ${x},${y},${z}`);
  const lanes = buildDrivingMap(layout.objects).lanes;
  const loopPrefixes = ['south-avenue-', 'south-bend-', 'west-south-', 'headland-tunnel-', 'west-north-', 'north-bend-', 'north-avenue-', 'high-bridge-'];
  const loopRoads = new Set(roads.filter(o => loopPrefixes.some(prefix => o.id.startsWith(prefix))).map(o => o.id));
  const starts = lanes.flatMap((lane, index) => lane.road === 'high-bridge-0-0-floor' ? [index] : []);
  assert.equal(starts.length, 2, 'the bridge has both driving directions');
  for (const start of starts) {
    const reachable = new Set(), queue = [...lanes[start].next];
    while (queue.length) {
      const index = queue.shift(); if (reachable.has(index)) continue;
      reachable.add(index); queue.push(...lanes[index].next);
    }
    assert(reachable.has(start), 'the directed route returns to its starting lane');
    const reachedRoads = new Set([...reachable].map(index => lanes[index].road));
    for (const id of loopRoads) assert(reachedRoads.has(id), `both directions reach ${id}`);
  }
});

test('pavement is separated from bare land and workshop and straight road surfaces meet without overlapping tops', () => {
  const shores = layout.objects.filter(item => item.piece === 'coastal-land');
  assert(shores.every(item => item.position[1] + item.size[1] <= -.2), 'bare land remains below the Y=0 road surface');
  const apron = layout.objects.find(item => item.id === 'workshop-apron');
  const floor = layout.objects.find(item => item.id === 'workshop-floor');
  assert.equal(apron.piece, 'harbor-forecourt', 'a plain parking slab does not invoke the road-model fallback');
  assert.equal(apron.position[2] - apron.size[2] / 2, floor.position[2] + floor.size[2] / 2);
  assert.equal(apron.position[1] + apron.size[1], floor.position[1] + floor.size[1]);
  for (const z of [-307.001, -307, -306.999]) assert(supportAt([-380, .02, z]), 'shared threshold keeps physical support');

  const roads = layout.objects.filter(item => item.piece === 'excavated-road' && !item.parts[0].rise);
  const run = roads.map(item => excavationRun(item));
  const distance = (a, b) => Math.hypot(...a.map((n, axis) => n - b[axis]));
  let joints = 0;
  for (let i = 0; i < roads.length; i++) for (let j = i + 1; j < roads.length; j++) {
    const a = run[i], b = run[j];
    if (![a.a, a.b].some(p => [b.a, b.b].some(q => distance(p, q) < 1e-5))) continue;
    const dx = a.b[0] - a.a[0], dz = a.b[2] - a.a[2], length = Math.hypot(dx, dz);
    const ox = b.b[0] - b.a[0], oz = b.b[2] - b.a[2];
    if (Math.abs(dx * oz - dz * ox) / length / Math.hypot(ox, oz) >= 1e-6) continue;
    const interval = item => {
      const part = item.parts[0], angle = item.yaw * Math.PI / 180;
      const c = Math.cos(angle), s = Math.sin(angle), ux = dx / length, uz = dz / length;
      const x = item.position[0] + c * part.position[0] * item.size[0] + s * part.position[2] * item.size[2];
      const z = item.position[2] - s * part.position[0] * item.size[0] + c * part.position[2] * item.size[2];
      const center = x * ux + z * uz;
      const radius = Math.abs(c * ux - s * uz) * part.size[0] * item.size[0] / 2 + Math.abs(s * ux + c * uz) * part.size[2] * item.size[2] / 2;
      return [center - radius, center + radius];
    };
    const one = interval(roads[i]), two = interval(roads[j]);
    assert(Math.abs(Math.min(one[1], two[1]) - Math.max(one[0], two[0])) < 1e-5, `flush physical seam at ${roads[i].id}/${roads[j].id}`);
    joints++;
  }
  assert(joints >= 50, 'the full straight return and tunnel seams were checked');
});

test('land spawns, workshop bays, tunnel and hierarchy remain usable at human scale', () => {
  for (const spawn of layout.spawns) {
    const [x, y, z] = spawn.position;
    for (const side of [-1, 1]) for (const end of [-2, 2])
      assert(solidAt([x + end, y - .1, z + side]), 'four-wheel spawn support');
    assert(!solidAt([x, y + 1.5, z]), 'unobstructed road spawn');
  }
  for (let z = -79; z <= 79; z += 4) for (const x of [-546, -540, -534]) {
    assert(solidAt([x, -.1, z]));
    assert(!solidAt([x, 3, z]), 'tunnel bore is physically cut from the hill');
    assert(solidAt([x, 8.3, z]), 'tunnel keeps a real roof');
  }
  for (const x of [-399, -391, -383, -375, -367])
    for (let z = -334; z <= -282; z += 2) assert(!solidAt([x, 2, z]), 'workshop bays open onto the forecourt');
  const building = new Set(scopeObjects(layout, 'harbor-workshop').map(o => o.id));
  const district = new Set(scopeObjects(layout, 'harbor-district', { recursive: true }).map(o => o.id));
  assert(building.has('workshop-roof') && building.has('workshop-floor'));
  assert([...building].every(id => district.has(id)));
  assert(!district.has('harbor-loop-carrier'), 'offshore infrastructure stays at world scope');
  assert.equal(scopeObjects(layout, 'harbor-empty-block').length, 0);
});


test('loose surfaces meet each other and the paved avenue without an overlapping top or a lip', () => {
  const sand = layout.objects.find(item => item.piece === 'terrain-sand');
  const mud = layout.objects.find(item => item.piece === 'terrain-mud');
  assert.equal(sand.position[0] + sand.size[0] / 2, mud.position[0] - mud.size[0] / 2);
  for (const strip of [sand, mud]) {
    const [x, , z] = strip.position;
    const edge = z - strip.size[2] / 2;
    assert.equal(pieceById(strip.piece).color, strip.color);
    assert.equal(strip.position[1] + strip.size[1], 0);
    for (const [offset, expected] of [[-.03, 'excavated-road'], [.03, strip.piece]]) {
      const below = [x, -.01, edge + offset];
      assert.deepEqual(layout.objects.filter(item => occupies(item, below)).map(item => item.piece), [expected]);
      assert(!solidAt([x, .01, edge + offset]));
    }
  }
});

test('the west passenger anchorage blocks boats and its visual fits the authored envelope', () => {
  const liner = layout.objects.find(o => o.piece === 'harbor-liner');
  const [x, y, z] = liner.position;
  assert(Math.abs(waterSurfaceAt(layout.objects, x, z) - HARBOR_LOOP_SEA_LEVEL) < 1e-8);
  assert(occupies(liner, [x, HARBOR_LOOP_SEA_LEVEL, z]));
  assert(occupies(liner, [x, HARBOR_LOOP_SEA_LEVEL - 4, z]));
  assert(!occupies(liner, [x + 30, HARBOR_LOOP_SEA_LEVEL, z]));
  assert.equal(y + 6, HARBOR_LOOP_SEA_LEVEL);
  const { geometry, windows } = buildLiner();
  try {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const [w, h, length] = liner.size;
    assert(min.x >= -w / 2 - .01 && max.x <= w / 2 + .01);
    assert(min.z >= -length / 2 - .01 && max.z <= length / 2 + .01);
    assert(min.y >= -.01 && max.y <= h + .01 && max.y > 45);
    assert((geometry.index?.count ?? geometry.attributes.position.count) / 3 < 5000);
  } finally {
    geometry.dispose();
    windows.dispose();
  }
});
