import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const assets = new URL('../../avenlab-server/src/assets/', import.meta.url);
const installed = JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP ?? new URL('blocks/binational_practice_colliders.json', assets), 'utf8'));
const graph = JSON.parse(readFileSync(process.env.AVENSKY_NAVIGATION_MAP ?? new URL('navigation/binational_practice.json', assets), 'utf8'));
const objects = installed.authored_layout.objects;
const names = new Map(objects.filter(object => object.id.startsWith('south-bay-')).map(object => [object.id, object.name]));
const lanes = graph.lanes.map(lane => names.get(lane.road));
const freewayNames = ['I-5 northbound', 'I-5 southbound'];

function cross(a, b, p) {
  return (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]);
}

function roadFaces(name) {
  const faces = [];
  for (const object of objects) {
    if (!object.solid || names.get(object.id) !== name || object.terrain?.surface !== 'firm') continue;
    assert.equal(object.terrain.columns, 2, object.id);
    const angle = (object.yaw ?? 0) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const points = object.terrain.points.map(point => {
      const [x, y, z] = point.map((n, axis) => n * object.size[axis]);
      const [tx, ty, tz] = object.position;
      return [tx + x * cos + z * sin, ty + y, tz - x * sin + z * cos];
    });
    for (let i = 0; i + 3 < points.length; i += 2) {
      faces.push([points[i], points[i + 2], points[i + 1]], [points[i + 1], points[i + 2], points[i + 3]]);
    }
  }
  return faces.filter(face => Math.abs(cross(...face)) > 1e-9);
}

// Both heights are affine over a shared triangle footprint. The minimum gap
// is attained at a vertex of the clipped polygon, including roadway edges.
function sharedPolygon(subject, clip) {
  let polygon = subject;
  const orientation = Math.sign(cross(...clip));
  for (let edge = 0; edge < 3 && polygon.length; edge++) {
    const a = clip[edge], b = clip[(edge + 1) % 3], input = polygon;
    polygon = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const dp = orientation * cross(a, b, p), dq = orientation * cross(a, b, q);
      if (dp >= 0) polygon.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        polygon.push(p.map((n, k) => n + t * (q[k] - n)));
      }
    }
  }
  return polygon;
}

function heightAt([a, b, c], point) {
  return (a[1] * cross(b, c, point) + b[1] * cross(c, a, point) + c[1] * cross(a, b, point)) / cross(a, b, c);
}

function crossingClearance(upper, lower) {
  let area = 0, minimum = Infinity;
  for (const top of roadFaces(upper)) {
    for (const bottom of lower) {
      const polygon = sharedPolygon(top, bottom);
      let sharedArea = 0;
      for (let i = 1; i + 1 < polygon.length; i++) sharedArea += Math.abs(cross(polygon[0], polygon[i], polygon[i + 1])) / 2;
      if (sharedArea < 1e-6) continue;
      area += sharedArea;
      for (const vertex of polygon) minimum = Math.min(minimum, heightAt(top, vertex) - heightAt(bottom, vertex));
    }
  }
  return { area, minimum };
}

for (const freeway of freewayNames) {
  test('H Street spans ' + freeway + ' with the local road on top', t => {
    const { area, minimum } = crossingClearance('H Street', roadFaces(freeway));
    assert.ok(area > 5, 'Missing road overlap: ' + area + ' square metres');
    assert.ok(minimum >= 5, 'Minimum H Street surface above ' + freeway + ': ' + minimum + ' m');
    t.diagnostic('Minimum pavement-to-pavement separation ' + minimum.toFixed(3) + ' m');
  });
}

test('H Street does not turn directly onto either I-5 carriageway at the bridge', () => {
  for (const road of ['H Street', ...freewayNames]) assert.ok(lanes.includes(road), 'Missing navigation lanes for ' + road);
  for (const [index, lane] of graph.lanes.entries()) {
    for (const next of lane.next) {
      const a = lanes[index], b = lanes[next];
      assert.ok(!(a === 'H Street' && freewayNames.includes(b) || b === 'H Street' && freewayNames.includes(a)),
        'False bridge turn between ' + a + ' and ' + b + ' at lane ' + index);
    }
  }
});

const movements = [
  ['I-5 northbound', 'SR-54 eastbound'],
  ['I-5 southbound', 'SR-54 eastbound'],
  ['SR-54 westbound', 'I-5 northbound'],
  ['SR-54 westbound', 'I-5 southbound'],
];
const connectorName = ([entry, exit]) => entry + ' → ' + exit;
const interchange = new Set([...movements.flat(), ...movements.map(connectorName)]);
const permitted = new Map();
for (const movement of movements) {
  const [entry, exit] = movement, ramp = connectorName(movement);
  if (!permitted.has(entry)) permitted.set(entry, new Set());
  permitted.get(entry).add(ramp);
  permitted.set(ramp, new Set([exit]));
}

test('overlapping I-5/SR-54 carriageways and connectors keep their permitted directed turns', () => {
  for (const [index, lane] of graph.lanes.entries()) {
    const from = lanes[index];
    if (!interchange.has(from)) continue;
    for (const next of lane.next) {
      const to = lanes[next];
      if (from !== to && interchange.has(to)) {
        assert.ok(permitted.get(from)?.has(to), 'False interchange turn: ' + from + ' → ' + to + ' at lane ' + index);
      }
    }
  }
});

for (const movement of movements) {
  const [entry, exit] = movement, ramp = connectorName(movement);
  test('travel from ' + entry + ' through its connector to ' + exit, () => {
    const queue = [];
    for (const [index, lane] of graph.lanes.entries()) {
      if (lanes[index] === entry) queue.push(...lane.next.filter(next => lanes[next] === ramp));
    }
    const visited = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      for (const next of graph.lanes[queue[i]].next) {
        if (lanes[next] === exit) return;
        if (lanes[next] !== ramp || visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
    assert.fail('No continuous directed path using ' + ramp);
  });
}

const eStreet = 'E Street';
const approach = 'E Street northbound entrance';
const northBranch = 'E Street to I-5 north';
const eastBranch = 'E Street to SR-54 east';
const exit9 = connectorName(movements[0]);

for (const [upper, under] of [
  [eStreet, 'I-5 northbound'], [eStreet, 'I-5 southbound'],
  [northBranch, exit9], ['SR-54 eastbound', northBranch], ['SR-54 westbound', northBranch],
]) {
  test(upper + ' crosses above ' + under + ' on its own deck', () => {
    const { area, minimum } = crossingClearance(upper, roadFaces(under));
    assert.ok(area > 5, 'Missing road overlap: ' + area + ' square metres');
    assert.ok(minimum >= 5, 'Insufficient deck separation between ' + upper + ' and ' + under + ': ' + minimum + ' m');
  });
}

const westApproach = 'West local approach to E Street';
const eastApproach = 'East local approach to E Street';

function followsRoads(path) {
  const queue = [], seen = new Set();
  for (const [i, name] of lanes.entries()) if (name === path[0]) queue.push([i, 0]);
  for (let i = 0; i < queue.length; i++) {
    const [lane, step] = queue[i];
    if (seen.has(lane)) continue;
    seen.add(lane);
    for (const next of graph.lanes[lane].next) {
      if (lanes[next] === path[step]) queue.push([next, step]);
      if (lanes[next] !== path[step + 1]) continue;
      if (step + 1 === path.length - 1) return true;
      queue.push([next, step + 1]);
    }
  }
  return false;
}

test('both local approaches to E Street reach each signed destination', () => {
  for (const entry of [['H Street', westApproach, eStreet], ['E Street / Bonita Road', eastApproach]]) {
    for (const exit of [[northBranch, 'I-5 northbound'], [eastBranch, exit9, 'SR-54 eastbound']]) {
      const path = [...entry, approach, ...exit];
      assert.ok(followsRoads(path), 'Missing directed movement: ' + path.join(' → '));
    }
  }
});

test('E Street reaches southbound I-5 through the H Street entrance', () => {
  const path = [eStreet, westApproach, 'I-5 southbound entry from H Street', 'I-5 southbound'];
  assert.ok(followsRoads(path), 'Missing surface-road access to southbound I-5: ' + path.join(' → '));
});

test('E Street and its two branches have only the intended interchange connections', () => {
  const eRoads = new Set([eStreet, approach, northBranch, eastBranch]);
  const allowed = new Map([
    [eStreet, new Set([approach])], [approach, new Set([northBranch, eastBranch])],
    [northBranch, new Set(['I-5 northbound'])], [eastBranch, new Set([exit9])],
  ]);
  for (const [idx, lane] of graph.lanes.entries()) {
    const from = lanes[idx];
    for (const next of lane.next) {
      const to = lanes[next];
      if (from === to || !(eRoads.has(from) || eRoads.has(to))) continue;
      if (!(eRoads.has(from) || interchange.has(from)) || !(eRoads.has(to) || interchange.has(to))) continue;
      assert.ok(allowed.get(from)?.has(to), 'False E Street turn: ' + from + ' → ' + to + ' at lane ' + idx);
    }
  }
});
