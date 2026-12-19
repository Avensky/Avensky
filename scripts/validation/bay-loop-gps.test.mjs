import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const revision = process.env.BAY_LOOP_TARGET ?? 'd1525b60c48dc22453a3a63f5ecfc501d51445f4';
assert.match(revision, /^[0-9a-f]{40}$/);
const path = 'avenlab-server/src/assets/navigation/binational_practice.json';
const graph = JSON.parse(execFileSync('git', ['show', revision + ':' + path], {
  encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
}));
assert.equal(graph.map_id, 'binational_practice');

// Exact lane anchors distinguish the Strand arrival at Palm from its opposite carriageway.
const barrio = 5048;
const palm = 5111;
const outbound = ['bin-barrio-approach', 'bay-bridge', 'bay-village', 'bay-strand', 'bin-ib-palm'];
const returning = ['bin-ib-palm', 'bi-i5', 'bin-downtown-feeder', 'bin-horton-avenue', 'bin-barrio-approach'];
const corridor = lane => lane.road.replace(/(?:-\d+)+$/, '');

// Check reachability on each named corridor in order. A shortcut through another
// district, an inferred reverse turn or an overlapping junction cannot satisfy a leg.
function route(lanes, start, end, corridors) {
  assert.equal(corridor(lanes[start]), corridors[0]);
  assert.equal(lanes[start].mode, 'road');
  assert.equal(corridor(lanes[end]), corridors.at(-1));
  const order = new Map(corridors.map((name, i) => [name, i]));
  const parent = new Map([[start, null]]);
  const queue = [start];
  for (const id of queue) {
    if (id === end) {
      const result = [];
      for (let index = end; index !== null; index = parent.get(index)) result.push(index);
      return result.reverse();
    }
    const lane = lanes[id];
    const stage = order.get(corridor(lane));
    for (const next of lane.next) {
      const target = lanes[next];
      assert.ok(target, 'invalid next lane from ' + id);
      if (parent.has(next) || target.mode !== 'road' || lane.to !== target.from) continue;
      const nextStage = order.get(corridor(target));
      if (nextStage !== stage && nextStage !== stage + 1) continue;
      parent.set(next, id);
      queue.push(next);
    }
  }
  return null;
}

test('directed Downtown to Palm circuit returns to the departure lane via I-5', t => {
  const { lanes } = graph;
  assert.equal(lanes[barrio].road, 'bin-barrio-approach-0');
  assert.equal(lanes[palm].road, 'bin-ib-palm-3');
  const toPalm = route(lanes, barrio, palm, outbound);
  const toDowntown = route(lanes, palm, barrio, returning);
  assert.ok(toPalm, 'no directed Downtown → Coronado → Silver Strand → Palm path');
  assert.ok(toDowntown, 'no directed Palm → I-5 → Downtown return');
  const loop = [...toPalm, ...toDowntown.slice(1)];
  const turns = loop.slice(1).flatMap((id, i) =>
    corridor(lanes[loop[i]]) === corridor(lanes[id]) ? [] : [[loop[i], id]]);
  t.diagnostic(JSON.stringify({ revision, start: barrio, palm, end: loop.at(-1),
    outboundTransitions: toPalm.length - 1, returnTransitions: toDowntown.length - 1, turns }));
});

test('a broken outbound Strand socket fails despite the surviving reverse connection', () => {
  const { lanes } = graph;
  assert.ok(lanes[4780].next.includes(5123));
  assert.ok(lanes[5122].next.includes(4781));
  const broken = lanes.with(4780, { ...lanes[4780], next: lanes[4780].next.filter(i => i !== 5123) });
  assert.equal(route(broken, barrio, palm, outbound), null);
});

test('changing only the junction identity breaks the Strand socket', () => {
  const { lanes } = graph;
  const displacedIdentity = lanes.with(5123, { ...lanes[5123], from: -1 });
  assert.equal(route(displacedIdentity, barrio, palm, outbound), null);
});
