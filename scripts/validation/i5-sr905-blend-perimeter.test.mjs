import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const generator = '546e010d5dad4fad7002a2d775f3418dfc856ef2';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024 });
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const near = (value, target, tolerance = 1e-7) =>
  assert.ok(Math.abs(value - target) <= tolerance, `expected ${target}, measured ${value}`);

function source(path, digest) {
  const bytes = git('show', world + ':avenlab-server/src/assets/' + path);
  assert.equal(sha256(bytes), digest);
  return JSON.parse(bytes);
}

// The two pinned support ribbons are unrotated two-column firm terrain grids.
function ribbonHeight(object) {
  assert.ok(object.solid && object.yaw === 0 && object.terrain.surface === 'firm');
  assert.equal(object.terrain.columns, 2);
  const vertices = object.terrain.points.map(point =>
    point.map((v, axis) => object.position[axis] + v * object.size[axis]));
  const faces = [];
  for (let i = 0; i + 3 < vertices.length; i += 2) {
    faces.push([vertices[i], vertices[i+2], vertices[i+1]],
      [vertices[i+1], vertices[i+2], vertices[i+3]]);
  }
  return (x, z) => {
    for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of faces) {
      const det = (bx-ax)*(cz-az) - (bz-az)*(cx-ax);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((x-ax)*(cz-az) - (z-az)*(cx-ax)) / det;
      const v = ((bx-ax)*(z-az) - (bz-az)*(x-ax)) / det;
      if (Math.min(u, v, 1-u-v) >= -1e-10) return ay + u*(by-ay) + v*(cy-ay);
    }
  };
}

function perimeter(faces) {
  const edges = new Map();
  // Shared vertices in adjacent clipped polygons can differ by floating-point roundoff.
  const key = point => point.map(v => v.toFixed(7)).join(',');
  for (const face of faces) {
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i+1)%3], opposite = face[(i+2)%3];
      const id = [key(a), key(b)].sort().join('/');
      if (!edges.has(id)) edges.set(id, []);
      edges.get(id).push({ a, b, opposite });
    }
  }
  for (const uses of edges.values()) assert.ok(uses.length <= 2, 'nonmanifold edge');
  return [...edges.values()].filter(uses => uses.length === 1).flat();
}

test('I-5/SR-905 protected blend perimeter against pinned adjacent support', t => {
  const temp = mkdtempSync(join(tmpdir(), 'sr905-perimeter-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  execFileSync('tar', ['-xf', '-', '-C', temp], { input: git('archive', generator,
    'frontend/scripts/i5-sr905-*.mjs', 'frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json') });
  const result = JSON.parse(execFileSync(process.execPath,
    [join(temp, 'frontend/scripts/i5-sr905-protected-cut-blend.mjs'), world]));
  assert.equal(result.worldId, 'binational_practice');
  assert.equal(result.revision, world);
  assert.equal(sha256(JSON.stringify(result.triangles)),
    'f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c');
  const nav = source('navigation/binational_practice.json',
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const collision = source('blocks/binational_practice_colliders.json',
    'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const height = id => ribbonHeight(collision.authored_layout.objects.find(o => o.id === id));
  const west = height('bi-sr905-west-0'), freeway = height('bi-i5-0-1');
  assert.ok(nav.lanes[3602].next.includes(4290));
  const lane = nav.lanes[4155], adjacent = nav.lanes[4154];
  assert.equal(lane.road, 'bi-sr905-west-0');
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z;
  const offset = (x, z) => (dx*(z-lane.start.z) - dz*(x-lane.start.x)) / Math.hypot(dx,dz);
  const halfWidth = -offset(adjacent.start.x, adjacent.start.z) / 2;
  near(halfWidth, 1.825);
  const onWestEdge = ([x,,z]) => Math.abs(offset(x,z)-halfWidth) < 1e-7;
  const endCaps = [];
  const edges = perimeter(result.triangles);
  assert.equal(edges.length, 6);
  for (const {a, b, opposite} of edges) {
    const [x,y,z] = a.map((v,i) => (v+b[i])/2);
    if (onWestEdge(a) === onWestEdge(b)) {
      near(y, onWestEdge(a) ? west(x,z) : freeway(x,z));
      continue;
    }
    const ex = b[0]-a[0], ez = b[2]-a[2];
    const side = Math.sign(ex*(opposite[2]-z) - ez*(opposite[0]-x));
    assert.ok(side);
    const step = side * 0.001 / Math.hypot(ex,ez);
    const outside = [x+ez*step, z-ex*step];
    endCaps.push({ x, z, westAboveBlendM: west(x,z)-y, blendAboveFreewayM: y-freeway(x,z),
      westContinues: Number.isFinite(west(...outside)), freewayContinues: Number.isFinite(freeway(...outside)) });
  }
  endCaps.sort((a,b) => a.x-b.x);
  assert.equal(endCaps.length, 2);
  // Capture which source actually extends 1 mm outside at each midpoint.
  const [left, right] = endCaps;
  near(left.x, 1067.258248, 1e-6);
  near(left.z, 2089.344441, 1e-6);
  assert.ok(left.westContinues && left.freewayContinues);
  near(left.westAboveBlendM, 0.149800963);
  near(left.blendAboveFreewayM, 0.219544423);
  near(right.x, 1077.139470, 1e-6);
  near(right.z, 2084.418994, 1e-6);
  assert.ok(right.westContinues && !right.freewayContinues);
  near(right.westAboveBlendM, 0.322927714);
  near(right.blendAboveFreewayM, 0.298973897);
  t.diagnostic(JSON.stringify(endCaps));
  if (process.env.SR905_REQUIRE_CONTINUITY === '1') {
    for (const edge of endCaps) {
      const residuals = [];
      if (edge.westContinues) residuals.push(Math.abs(edge.westAboveBlendM));
      if (edge.freewayContinues) residuals.push(Math.abs(edge.blendAboveFreewayM));
      assert.ok(Math.min(...residuals) <= 1e-7,
        `no matching source support at X/Z ${edge.x}, ${edge.z}: residuals (m) ${residuals}`);
    }
  }
});
