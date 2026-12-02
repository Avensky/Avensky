import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Vector3 } from 'three';
import { MAX_ROAD_SURFACE_STATIONS, roadRibbonFromCurve, roadRibbonFromPoints, roadSurfaceMesh, roadWorldSections } from '../src/worldBuilder/roads/parametricRoad.ts';
import { duplicatePiece, emptyLayout, parseLayout, parseLayoutText, layoutJSON, updatePiece } from '../src/worldBuilder/document/layoutDocument.ts';
import { buildDrivingMap } from '../src/navigation/lanes/drivingLanes.ts';
import { colliderBox, excavateRoute, presetPath } from '../src/worldBuilder/generation/excavation.ts';

const bridge = {
  point: t => [200 + 650 * Math.sin(Math.PI * t), 52 * Math.sin(Math.PI * t) ** 2, -650 * Math.cos(Math.PI * t)],
  tangent: t => [650 * Math.PI * Math.cos(Math.PI * t), 104 * Math.PI * Math.sin(Math.PI * t) * Math.cos(Math.PI * t), 650 * Math.PI * Math.sin(Math.PI * t)],
};
const center = section => section[0].map((n, i) => (n + section[1][i]) / 2);
const distance = (a, b) => Math.hypot(...a.map((n, i) => n - b[i]));
const sectionsOf = objects => objects.flatMap((o, i) => roadWorldSections(o).slice(i ? 1 : 0));
function pointSegmentDistance(p, a, b) {
  const ab = b.map((n, i) => n - a[i]), ap = p.map((n, i) => n - a[i]);
  const t = Math.max(0, Math.min(1, ab.reduce((sum, n, i) => sum + n * ap[i], 0) / ab.reduce((sum, n) => sum + n * n, 0)));
  return distance(p, a.map((n, i) => n + ab[i] * t));
}
function triangles(objects) {
  return objects.flatMap(item => {
    const { vertices, indices } = roadSurfaceMesh(item.roadSurface), angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const points = vertices.map(p => {
      const [x, y, z] = p.map((n, i) => n * item.size[i]);
      return new Vector3(item.position[0] + c * x + s * z, item.position[1] + y, item.position[2] - s * x + c * z);
    });
    return indices.map(t => t.map(i => points[i]));
  });
}
function height(mesh, x, z) {
  const ray = new Ray(new Vector3(x, 100, z), new Vector3(0, -1, 0)), hit = new Vector3();
  let y = -Infinity;
  for (const [a, b, c] of mesh) if (ray.intersectTriangle(a, b, c, false, hit)) y = Math.max(y, hit.y);
  return y;
}

test('analytic Harbor bridge stays within one centimetre at center and both edges, with shared chunk joints', () => {
  const objects = roadRibbonFromCurve('harbor-bridge', 'Harbor bridge', bridge, { width: 18 });
  assert(objects.length > 1 && objects.length < 8);
  const stations = sectionsOf(objects), centers = stations.map(center);
  assert(centers.length > 1000 && centers.length < 2200);
  for (const object of objects) {
    assert(object.size.every(n => n <= 480.00001));
    assert(object.roadSurface.sections.length <= 257);
    assert.equal(object.parts.length, 0, 'no hidden cuboid approximation');
  }
  for (let i = 1; i < objects.length; i++) {
    const a = roadWorldSections(objects[i - 1]).at(-1), b = roadWorldSections(objects[i])[0];
    assert(a.every((p, side) => distance(p, b[side]) < 1e-10), 'chunks share their actual edge stations');
  }
  let maxError = 0;
  for (let i = 1; i < centers.length; i++) assert(distance(centers[i], centers[i - 1]) <= 2.000001);
  // Independent dense analytic points, including points not used by adaptive sampling.
  for (let i = 0, nearest = 0; i <= 7000; i++) {
    const t = i / 7000, p = bridge.point(t), v = bridge.tangent(t), norm = Math.hypot(v[0], v[2]);
    while (nearest < centers.length - 2 && distance(p, centers[nearest + 2]) < distance(p, centers[nearest])) nearest++;
    for (const side of [-1, 0, 1]) {
      const expected = [p[0] + side * 9 * v[2] / norm, p[1], p[2] - side * 9 * v[0] / norm];
      const at = index => side ? stations[index][side < 0 ? 0 : 1] : centers[index];
      let error = Infinity;
      for (let j = Math.max(0, nearest - 2); j < Math.min(centers.length - 1, nearest + 3); j++) error = Math.min(error, pointSegmentDistance(expected, at(j), at(j + 1)));
      maxError = Math.max(maxError, error);
    }
  }
  assert(maxError < .01, `maximum curve error ${maxError} m`);
  assert(Math.abs(centers[0][1]) < 1e-8 && Math.abs(centers.at(-1)[1]) < 1e-8);
  assert(Math.abs((centers[1][1] - centers[0][1]) / distance(centers[0], centers[1])) < .001, 'entry grade eases into level road');
  assert(distance(centers.at(-1), bridge.point(1)) < 1e-8);
});

test('banked curved road mesh carries all wheel paths and leaves the inner bend open', () => {
  const radius = 80, bank = .1;
  const curve = { point: t => [radius * (1 - Math.cos(t * Math.PI / 2)), 10 + 6 * t, radius * Math.sin(t * Math.PI / 2)],
    tangent: t => [radius * Math.PI / 2 * Math.sin(t * Math.PI / 2), 6, radius * Math.PI / 2 * Math.cos(t * Math.PI / 2)] };
  const objects = roadRibbonFromCurve('curve', 'Banked curve', curve, { width: 12, bank: () => bank });
  const mesh = triangles(objects), stations = sectionsOf(objects);
  for (let i = 1; i < stations.length; i++) for (const along of [.000001, .999999]) for (const fraction of [.1, .5, .9]) {
    const station = stations[i - 1].map((p, side) => p.map((n, axis) => n * (1 - along) + stations[i][side][axis] * along));
    const p = station[0].map((n, axis) => n * (1 - fraction) + station[1][axis] * fraction);
    // Sample immediately on both sides of every seam. The exact floating
    // edge itself is implementation-dependent in THREE.Ray's zero-tolerance
    // barycentric test; the native Rapier test covers exact shared stations.
    assert(Math.abs(height(mesh, p[0], p[2]) - p[1]) < 1e-6, 'wheel path meets the actual mesh on both sides of every seam');
  }
  assert.equal(height(mesh, 45, 20), -Infinity, 'no rectangular collider fills the inside of a curve');
  assert(height(mesh, 79.5, 80) > 15.5);
  assert(Math.abs(stations[30][1][1] - stations[30][0][1]) > 1, 'banked cross-section retained');
});

test('continuous roads survive export, scale and rotate with coherent elevation-aware driving lanes', () => {
  const objects = roadRibbonFromPoints('road', 'Road', [[0, 0, 0], [0, 2, 40], [8, 5, 80]], { width: 12 });
  const doc = { ...emptyLayout('curve'), ground: false, repeat: false, objects };
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
  for (const object of doc.objects) { object.yaw = 37; object.position[0] += 50; object.position[1] += 20; object.size[1] *= 2; }
  const laneMap = buildDrivingMap(objects);
  assert(laneMap.lanes.length > 50);
  const sections = sectionsOf(objects), first = center(sections[0]), last = center(sections.at(-1));
  assert(laneMap.junctions.some(p => distance(first, [p.x, p.y, p.z]) < 1e-6));
  assert(laneMap.junctions.some(p => distance(last, [p.x, p.y, p.z]) < 1e-6));
  assert(laneMap.lanes.every(lane => lane.mode === 'road' && lane.start.y >= 20 && lane.end.y >= 20));
  const bad = structuredClone(doc); bad.objects[0].roadSurface.sections.reverse();
  assert.throws(() => parseLayout(bad), /folding/);
  const legacy = { ...emptyLayout('old'), objects: [colliderBox('old-road', 'road', [0, 0, 0], [12, .5, 40])] };
  assert.deepEqual(parseLayoutText(layoutJSON(legacy)), legacy, 'saved slab roads require no migration');
});

test('new editor cuts carve the same continuous centerline and keep legacy generator output stable', () => {
  const base = { ...emptyLayout('cut'), ground: false, repeat: false, objects: [colliderBox('hill', 'mountain-test', [20, -5, 20], [100, 30, 100])] };
  const options = { kind: 'tunnel', points: presetPath(80, 50, [-10, 0, -20], 0, 8), width: 12, height: 7, depth: 6, resolution: 2, rails: true, waterfall: false };
  const legacy = excavateRoute(base, options);
  assert(legacy.doc.objects.some(o => o.piece === 'excavated-road'));
  const smooth = excavateRoute(base, { ...options, continuousSurface: true });
  assert(smooth.doc.objects.some(o => o.roadSurface));
  assert(!smooth.doc.objects.some(o => o.piece === 'excavated-road'));
  assert.deepEqual(smooth.obstructions, []);
  assert.doesNotThrow(() => parseLayoutText(layoutJSON(smooth.doc)));
  const road = smooth.doc.objects.filter(o => o.roadSurface), mesh = triangles(road);
  const stations = sectionsOf(road);
  for (let i = 1; i < stations.length; i++) {
    const a = center(stations[i - 1]), b = center(stations[i]), p = a.map((n, axis) => n * .51 + b[axis] * .49);
    assert(Math.abs(height(mesh, p[0], p[2]) - p[1]) < .01);
  }
});

test('global road station budget rejects one extra station and duplicate meshes even with collision disabled', () => {
  assert.equal(MAX_ROAD_SURFACE_STATIONS, 16_384);
  const prototype = roadRibbonFromPoints('prototype', 'Road', [[0, 0, 0], [0, 0, 100]], { width: 12 })[0];
  prototype.solid = false;
  prototype.roadSurface.sections = Array.from({ length: 256 }, (_, i) => [[-.5, 1, -.5 + i / 255], [.5, 1, -.5 + i / 255]]);
  const doc = { ...emptyLayout('budget'), objects: Array.from({ length: 64 }, (_, i) => ({ ...structuredClone(prototype), id: `road-${i}` })) };
  assert.doesNotThrow(() => parseLayout(doc), 'the exact global limit remains usable');
  const resized = updatePiece(doc, 'road-0', { size: [16, 2, 160], yaw: 90 });
  assert.equal(resized.objects.reduce((n, o) => n + o.roadSurface.sections.length, 0), MAX_ROAD_SURFACE_STATIONS);
  assert.throws(() => updatePiece(resized, 'road-0', { size: [-16, 2, 160] }), /out of range/, 'negative scale cannot reverse the mesh winding');
  assert.throws(() => duplicatePiece(resized, 'road-0', 1), /16384 road stations/, 'normal editor duplication checks mesh complexity');
  const over = structuredClone(resized), sections = over.objects[0].roadSurface.sections;
  sections.splice(1, 0, sections[0].map((p, side) => p.map((n, axis) => (n + sections[1][side][axis]) / 2)));
  assert.equal(sections.length, 257, 'every individual mesh is still within its own limit');
  assert.throws(() => parseLayout(over), /16384 road stations/, 'one additional valid station exceeds the global budget');
});
