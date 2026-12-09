// AVENSKY_SEGMENT=i5-2 node --test frontend/tests/binational-segments.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { binationalRoads } from '../src/worldBuilder/roads/binationalRoads.ts';
import { bajaCorridors } from '../src/worldBuilder/roads/bajaCaliforniaCorridors.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { lanePath } from '../src/navigation/lanes/laneRoute.ts';
import { makeWorld } from './fixtures/threeCityCollisionWorld.mjs';

// Check against intended sockets. Inferring neighbors from proximity would
// silently drop a disconnected neighbor exactly when this check is needed.
const sections = [
  ...bajaCorridors.flatMap(c => c.sections),
  ...[
    ['i5-0', 'i5-san-ysidro', '905-junction'],
    ['i5-1', '905-junction', 'palm-avenue'],
    ['i5-2', 'palm-avenue', 'downtown-i5'],
    ['i5-3', 'downtown-i5', 'washington-i5'],
    ['i5-4', 'washington-i5', 'north-i5'],
    ['sr905-west', '905-west', '905-approach'],
    ['sr905', '905-approach', 'sr905-otay'],
    ['i5-905-ramp', '905-junction', '905-approach'],
  ].map(([id, from, to]) => ({id, from, to})),
];
const {paths, objects} = binationalRoads();
const byId = new Map(paths.map(p => [p.id, p]));
const selection = process.env.AVENSKY_SEGMENT;
const selected = sections.filter(s => selection === undefined || s.id === selection);
assert.ok(selected.length, 'Choose a segment from ' + sections.map(s => s.id).join(', '));
assert.deepEqual(new Set(byId.keys()), new Set(sections.map(s => s.id)));
await RAPIER.init();

for (const section of selected) test('regional road and adjacent seams · ' + section.id, context => {
  const {id, from, to} = section;
  const {points, width} = byId.get(id);
  const local = new Set([id]);
  for (const [socket, point] of [[from, points[0]], [to, points.at(-1)]]) {
    const neighbors = sections.filter(s => s !== section && (s.from === socket || s.to === socket));
    for (const neighbor of neighbors) {
      const other = byId.get(neighbor.id).points.at(neighbor.from === socket ? 0 : -1);
      assert.ok(Math.hypot(...point.map((v, i) => v - other[i])) < .01, socket);
      local.add(neighbor.id);
    }
  }
  const sectionId = road => road.slice(3, road.lastIndexOf('-'));
  const decks = objects.filter(o => o.terrain?.traffic && local.has(sectionId(o.id)));
  const graph = buildDrivingMap(decks);
  const endpoint = (key, last, inbound) => {
    const [x,y,z] = byId.get(key).points.at(last ? -1 : 0);
    const lane = graph.lanes.findIndex(l => {
      const j = graph.junctions[inbound ? l.to : l.from];
      return sectionId(l.road) === key && Math.hypot(j.x-x, j.y-y, j.z-z) < .1;
    });
    assert.ok(lane >= 0, key);
    return {lane, t:.5};
  };
  for (const end of [false,true]) {
    assert.ok(lanePath(graph, endpoint(id, !end, false), endpoint(id, end, true)), id + ' continuity');
  }
  for (const key of local) {
    if (key === id) continue;
    const other = sections.find(s => s.id === key);
    const end = other.from === to || other.to === to;
    const reverse = other.to === (end ? to : from);
    assert.ok(lanePath(graph, endpoint(id, end, true), endpoint(key, reverse, false)), id + ' → ' + key);
    assert.ok(lanePath(graph, endpoint(key, reverse, true), endpoint(id, end, false)), key + ' → ' + id);
  }
  // Follow the mitered edges through bends and across chunk boundaries.
  // A fixed normal to each chord would probe outside the deck on tight turns.
  const pavement = decks.filter(o => sectionId(o.id) === id);
  const rows = pavement.flatMap((o, chunk) => {
    const pts = o.terrain.points.map(p => p.map((v, j) => v*o.size[j]+o.position[j]));
    return pts.flatMap((a,j) => j%2 || (!j && chunk) ? [] : [[a,pts[j+1]]]);
  });
  assert.equal(rows.length, points.length);
  const steep = new Set();
  const world = makeWorld({objects: pavement});
  try {
    for (let i = 1; i < points.length; i++) {
      const [x,y,z] = points[i-1], [u,v,w] = points[i];
      const length = Math.hypot(u-x, w-z);
      assert.ok(Math.abs(v-y)/length < .18, id + ' grade ' + i);
      for (const t of [.08, .5, .92]) for (const side of [-1,1]) for (const wheel of [-.85,.85]) {
        const k = .5 + side*.25 + wheel/width;
        const track = ([a,b]) => a.map((value,j) => value + k*(b[j]-value));
        const p = track(rows[i-1]), q = track(rows[i]);
        const at = {x:p[0]+(q[0]-p[0])*t, y:y+(v-y)*t+.7, z:p[2]+(q[2]-p[2])*t};
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(at,{x:0,y:-1,z:0}),1.4,true);
        assert.ok(hit && hit.normal.y > 0, id + ' missing deck ' + i + ' at ' + t);
        if (hit.normal.y < .85) steep.add(i);
      }
    }
    // The compressed MEX-3 hairpin still needs a wider inside bend. Keep
    // reporting that debt, and catch any additional steep deck faces.
    if (steep.size) context.diagnostic(id + ' steep deck faces at spans ' + [...steep].join(', '));
    for (const span of steep) assert.ok(id === '3-valle' && [26,27].includes(span), id + ' steep span ' + span);
  } finally {
    world.free();
  }
});
