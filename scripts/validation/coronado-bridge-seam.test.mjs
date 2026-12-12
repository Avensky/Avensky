import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

// Read both installed exports from one immutable Git tree, independently of the worktree.
const revision = process.env.BAY_LOOP_TARGET ?? '4b7cf7bac11f03ffd4491ba2f5bedce85e1bb162';
assert.match(revision, /^[0-9a-f]{40}$/);
function load(path) {
  const text = execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path],
    {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
  return JSON.parse(text);
}
const objects = load('blocks/binational_practice_colliders.json').authored_layout.objects;
const {lanes} = load('navigation/binational_practice.json');
const decks = ['bay-bridge-0', 'bay-bridge-1'];

function stripPoints(layout, id) {
  const item = layout.find(object => object.id === id);
  assert.ok(item?.solid && item.piece === 'terrain-grid', 'missing solid ' + id);
  assert.equal(item.terrain.columns, 2);
  const angle = item.yaw * Math.PI / 180;
  const points = item.terrain.points;
  assert.ok(points.length >= 4 && points.length % 2 === 0, 'incomplete strip ' + id);
  return points.map(point => {
    const [x, y, z] = point.map((v, i) => v * item.size[i]);
    return {x:item.position[0] + x*Math.cos(angle) + z*Math.sin(angle),
      y:item.position[1] + y, z:item.position[2] - x*Math.sin(angle) + z*Math.cos(angle)};
  });
}

function seamEdge(layout, id, end) {
  const points = stripPoints(layout, id);
  return end ? points.slice(-2) : points.slice(0, 2);
}

function parapetProfile(layout, section) {
  const deck = stripPoints(layout, decks[section]);
  const rails = [1, -1].map(side => stripPoints(layout, `bay-bridge-parapet-${side}-${section}`));
  let minRiseM = Infinity, minOpeningM = Infinity, maxToeOffsetM = 0;
  for (const rail of rails) assert.equal(rail.length, deck.length, 'parapet row count');
  for (let row = 0; row < deck.length; row += 2) {
    for (const [side, rail] of rails.entries()) {
      const edge = deck[row + side], toe = rail[row], top = rail[row + 1];
      maxToeOffsetM = Math.max(maxToeOffsetM, Math.hypot(toe.x-edge.x, toe.z-edge.z));
      assert.ok(toe.y <= edge.y, 'parapet starts above pavement at row ' + row/2);
      minRiseM = Math.min(minRiseM, top.y-edge.y);
    }
    const left = rails[0][row + 1], right = rails[1][row + 1];
    minOpeningM = Math.min(minOpeningM, Math.hypot(left.x-right.x, left.z-right.z));
  }
  // Rounded regression bounds from the installed game geometry, in metres.
  assert.ok(maxToeOffsetM <= 0.001, 'parapet toe displaced from deck edge');
  assert.ok(minRiseM >= 1.039, 'parapet top below baseline');
  assert.ok(minOpeningM >= 12.639, 'parapet opening below baseline');
  return {section, rows:deck.length/2, maxToeOffsetM, minRiseM, minOpeningM};
}

test('Coronado parapet profiles cover both pavement edges at every authored row', t => {
  t.diagnostic(JSON.stringify({revision, profiles:decks.map((_, i) => parapetProfile(objects, i))}));
});

test('Coronado parapet profile rejects interior damage with intact section ends', () => {
  const rail = objects.find(o => o.id === 'bay-bridge-parapet-1-0');
  function displace(index, axis, metres) {
    const changed = structuredClone(rail);
    changed.terrain.points[index][axis] += metres / rail.size[axis];
    return objects.map(o => o === rail ? changed : o);
  }
  assert.throws(() => parapetProfile(displace(2, 0, 0.05), 0), /toe displaced/);
  assert.throws(() => parapetProfile(displace(3, 1, -0.1), 0), /top below/);
});

function measure(layout, graph) {
  const joins = [decks, ...[-1, 1].map(side => [0, 1].map(i => `bay-bridge-parapet-${side}-${i}`))];
  const gaps = joins.map(([from, to]) => {
    const next = seamEdge(layout, to, false);
    return Math.max(...seamEdge(layout, from, true).map((p, i) =>
      Math.hypot(p.x-next[i].x, p.y-next[i].y, p.z-next[i].z)));
  });
  assert.ok(gaps.every(gap => gap <= 0.001), 'deck or parapet seam exceeds 1 mm');
  // The upper inner vertices bound the opening in plan at this cross-section.
  const [a,b] = joins.slice(1).map(([id]) => {
    const edge = seamEdge(layout, id, true);
    return edge[0].y > edge[1].y ? edge[0] : edge[1];
  });
  const dx = b.x-a.x, dz = b.z-a.z, widthM = Math.hypot(dx,dz);
  const side = p => dx*(p.z-a.z)-dz*(p.x-a.x);
  const movements = decks.map((road, i) => {
    const pairs = [];
    graph.forEach((lane,index) => {
      if (lane.road !== road || lane.mode !== 'road') return;
      for (const next of lane.next) {
        if (graph[next]?.road === decks[1-i] && graph[next].mode === 'road') pairs.push([index,next]);
      }
    });
    assert.equal(pairs.length, 1, 'expected one directed bridge join from ' + road);
    const [from,to] = pairs[0];
    assert.equal(graph[from].to, graph[to].from, 'bridge junction identity');
    const p = graph[from].end, q = graph[to].start;
    assert.ok(side(p)*side(q) < 0, 'GPS chord misses bridge seam');
    const t = side(p)/(side(p)-side(q));
    const acrossM = ((p.x+t*(q.x-p.x)-a.x)*dx + (p.z+t*(q.z-p.z)-a.z)*dz)/widthM;
    const nearestRailM = Math.min(acrossM,widthM-acrossM);
    assert.ok(nearestRailM > 0, 'GPS chord crosses outside the parapets');
    return {from,to,nearestRailM};
  });
  return {revision, gapsM:gaps, widthM, movements};
}

test('both directed Coronado Bridge joins cross between continuous solid parapets', t => {
  t.diagnostic(JSON.stringify(measure(objects,lanes)));
});

test('synthetic controls detect a displaced parapet and a missing reverse GPS link', () => {
  const strip = (id,startZ,row) => ({
    id, solid:true, piece:'terrain-grid', yaw:0, position:[0,0,startZ], size:[1,1,1],
    terrain:{columns:2,points:[0,1].flatMap(z => row.map(([x,y]) => [x,y,z]))},
  });
  const layout = decks.flatMap((id,i) => [
    strip(id,i,[[-5,0],[5,0]]),
    strip('bay-bridge-parapet-1-'+i,i,[[-5,0],[-4.9,1]]),
    strip('bay-bridge-parapet--1-'+i,i,[[5,0],[4.9,1]]),
  ]);
  const lane = (road,x,start,end,from,to,next) => ({
    road,mode:'road',from,to,next,start:{x,z:start},end:{x,z:end},
  });
  const graph = [lane(decks[0],2,0,.9,0,1,[1]),lane(decks[1],2,1.1,2,1,2,[]),
    lane(decks[1],-2,2,1.1,2,1,[3]),lane(decks[0],-2,.9,0,1,0,[])];
  const baseline = measure(layout,graph);
  assert.deepEqual(baseline.gapsM,[0,0,0]);
  for (const move of baseline.movements) assert.ok(Math.abs(move.nearestRailM-2.9)<1e-9);
  const displaced = layout.map(o => o.id === 'bay-bridge-parapet-1-1'
    ? {...o,position:[o.position[0]+0.05,...o.position.slice(1)]} : o);
  assert.throws(() => measure(displaced,graph), /seam exceeds/);
  const oneWay = graph.map(l => l.road === decks[1] ? {...l,next:[]} : l);
  assert.throws(() => measure(layout,oneWay), /directed bridge join/);
});
