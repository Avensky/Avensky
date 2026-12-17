// Run with Node 24 and pulled full GLBs. This checks the visible silhouette
// against the fitted solids. Wheel contact and ramp clearance need Rapier tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { vehicleModelUrl } from '../src/vehicles/assetCatalog.ts';
import { measureVisualReference, solveVisualAlignment } from '../src/vehicles/tools/visualAlignment.ts';
import { loadVehicleGeometry } from './load-vehicle-geometry.mjs';

const rust = name => readFileSync(new URL('../../avenlab-server/src/' + name + '.rs', import.meta.url), 'utf8')
  .replace(/\/\/[^\n]*/g, '');
const configs = rust('vehicle_setup');
const profiles = rust('road_hulls');
const pilots = ['ae86', 'brz', 'camaro'];

// Accept numeric literals only. A change to how the profiles are authored
// should fail loudly and require a fresh review of the audit.
function config(name) {
  const block = configs.match(new RegExp('pub const ' + name + '\\s*:\\s*VehicleConfig\\s*=\\s*VehicleConfig\\s*\\{([\\s\\S]*?)\\n\\};'))?.[1];
  assert(block, 'Missing VehicleConfig ' + name);
  const parent = block.match(/\.\.([A-Z0-9_]+)/)?.[1];
  const fields = parent ? config(parent) : {};
  for (const [, key, value] of block.matchAll(/(wheel_y|wheel_radius|suspension_rest_length|suspension_max_length|suspension_sag|chassis_half_extents|chassis_com_offset)\s*:\s*(\[[^\]]+\]|[^,]+),/g))
    fields[key] = value.startsWith('[') ? value.slice(1, -1).split(',').map(Number) : Number(value);
  return fields;
}

export function pilotHull(id) {
  assert(pilots.includes(id), 'Unknown road pilot ' + id);
  const c = config(id.toUpperCase());
  const match = [...profiles.matchAll(/Self::(\w+)\s*=>\s*Profile\s*\{([^}]+)\}/g)]
    .find(([, key]) => key.toLowerCase() === id);
  assert(match, 'Missing road profile ' + id);
  function rows(key, fields) {
    const data = match[2].match(new RegExp(key + '\\s*:\\s*(\\[\\s*\\[[\\s\\S]*?\\]\\s*,?\\s*\\])'))?.[1];
    assert(data, 'Missing stations ' + id + '/' + key);
    const values = JSON.parse(data.replace(/,\s*\]/g, ']'));
    assert(values.length >= 3 && values.every(row => row.length === fields && row.every(Number.isFinite) && row[1] > 0));
    return values;
  }
  const centerX = Number(match[2].match(/center_x\s*:\s*([^,]+),/)?.[1]);
  assert(Number.isFinite(centerX), 'Invalid center X for ' + id);
  const ride = c.wheel_radius - c.wheel_y + c.suspension_rest_length + c.suspension_max_length - c.suspension_sag;
  const half = c.chassis_half_extents;
  assert.deepEqual(c.chassis_com_offset, [0, 0, 0], 'Recheck chassis origin');
  assert(Number.isFinite(ride) && half.length === 3 && half.every(v => v > 0));
  return { body: rows('body', 5), cabin: rows('cabin', 3), half, ride, centerX, radius: c.wheel_radius };
}

export function pilotVertices({body, cabin, half, centerX}) {
  const pair = (x, y, z) => [[centerX - x, y, z], [centerX + x, y, z]];
  const shell = body.flatMap(([z, width, shoulder, upper, top]) => [
    ...pair(width, -half[1], z), ...pair(width, shoulder, z), ...pair(upper, top, z),
  ]);
  const roof = cabin.flatMap(([z, width, y]) => pair(width, y, z));
  return { shell, roof };
}

// At a fixed Z, the maximum X or Y of a convex hull lies on a segment
// between two original vertices. Treat the two children separately.
function support(stations, z, axis, sign = 1) {
  let best = -Infinity;
  for (const a of stations) for (const b of stations) {
    if (a[2] <= z && z <= b[2] && a[2] !== b[2])
      best = Math.max(best, sign * (a[axis] + (b[axis] - a[axis]) * (z - a[2]) / (b[2] - a[2])));
  }
  return best;
}

function sections(scene, id, hull) {
  const wheels = ['FL', 'FR', 'RL', 'RR'].map(corner => scene.getObjectByName(
    id === 'camaro' ? corner + '_TIRE' : (id === 'brz' ? 'WHEEL_' : 'Wheel_') + corner));
  const reference = measureVisualReference(scene, scene, wheels);
  assert.equal(reference.samples, 4, 'Missing stock wheel geometry for ' + id);
  const { offset } = solveVisualAlignment(reference, {
    nominal_wheel_center_y: hull.radius - hull.ride, wheel_radius: hull.radius, chassis_offset: [0, 0, 0],
  });
  const halfLength = hull.half[2], step = halfLength / 20;
  // Exclude the last 5% at either end from width/top statistics where even
  // millimetres of tip rounding can swamp a section. Check Z tips separately.
  const cuts = Array.from({length: 39}, (_, i) => ({
    z: (i - 19) * step, left: -Infinity, right: -Infinity, top: -Infinity,
  }));
  let tail = Infinity, nose = -Infinity;
  const point = new Vector3();
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    if (/MIRROR|WING|SPOILER|^BODY_FIN$|^Mesh(142|143|151|154)_/i.test(mesh.name)) return;
    for (let node = mesh; node; node = node.parent)
      if (/^(Wheel_(FL|FR|RL|RR)|(FL|FR|RL|RR)_(TIRE|RIM|ROTOR))$/i.test(node.name)) return;
    const { attributes: { position }, index } = mesh.geometry;
    const points = [];
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      point.y += offset[1];
      points.push(point.clone());
      tail = Math.min(tail, point.z);
      nose = Math.max(nose, point.z);
    }
    // Intersect the edges of the real triangles with each slice. Counting
    // nearby vertices alone misses long hood, door and windshield faces.
    const trim = id === 'ae86' && mesh.name === 'Plane012_5';
    const floor = -hull.half[1];
    const near = new Vector3(), far = new Vector3();
    function slice(a, b, c) {
      if (a.z > b.z) [a,b] = [b,a];
      if (b.z > c.z) [b,c] = [c,b];
      if (a.z > b.z) [a,b] = [b,a];
      if (a.z === c.z) return;
      const start = Math.max(0, Math.ceil(a.z / step) + 19);
      const last = Math.min(38, Math.floor(c.z / step) + 19);
      for (let i = start; i <= last; i++) {
        const cut = cuts[i], z = cut.z;
        near.lerpVectors(a, c, (z - a.z) / (c.z - a.z));
        if (z === b.z) far.copy(b);
        else if (z < b.z) far.lerpVectors(a, b, (z - a.z) / (b.z - a.z));
        else far.lerpVectors(b, c, (z - b.z) / (c.z - b.z));
        // Clip the segment to the physical floor. Skirts below it are cosmetic.
        const low = near.y < far.y ? near : far, high = low === near ? far : near;
        if (high.y < floor) continue;
        if (low.y < floor) low.lerp(high, (floor - low.y) / (high.y - low.y));
        cut.top = Math.max(cut.top, high.y);
        // AE86 mirror housings share the trim mesh. Only use its lower
        // section for width, retaining the uninterrupted painted doors.
        if (trim && high.y > 2 * hull.radius - hull.ride) continue;
        cut.left = Math.max(cut.left, near.x, far.x);
        cut.right = Math.max(cut.right, -near.x, -far.x);
      }
    }
    const vertex = i => points[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      slice(vertex(i), vertex(i+1), vertex(i+2));
    }
  });
  return { cuts, tail, nose, offset: offset[1] };
}

const mm = metres => Math.round(1000 * metres);
const mae = list => list.reduce((total, x) => total + Math.abs(x), 0) / list.length;
const bounds = values => ({ under: mm(Math.max(0, -Math.min(...values))), over: mm(Math.max(0, ...values)) });

export async function checkPilot(id) {
  const hull = pilotHull(id);
  const path = vehicleModelUrl(id);
  const bytes = readFileSync(new URL('../public' + path, import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'Pull GLB through Git LFS at ' + path);
  const { scene } = await loadVehicleGeometry(bytes);
  const { cuts, tail, nose, offset } = sections(scene, id, hull);
  const { body, half } = hull;
  const { shell, roof } = pilotVertices(hull);
  const groups = { tail: [], cabin: [], nose: [] };
  const old = [], fitted = [];
  for (const {z, left, right, top} of cuts) {
    const xPlus = Math.max(support(shell, z, 0), support(roof, z, 0));
    const xMinus = Math.max(support(shell, z, 0, -1), support(roof, z, 0, -1));
    const height = Math.max(support(shell, z, 1), support(roof, z, 1));
    assert([xPlus, xMinus, height, left, right, top].every(Number.isFinite), id + ' missing section at ' + z);
    const errors = [xPlus - left, xMinus - right, height - top];
    if (process.argv.includes('--details')) console.log(id, 'Z', mm(z), 'Delta X+, X-, Y', errors.map(mm).join(' '), 'mm');
    groups[z < -half[2]/2 ? 'tail' : z > half[2]/2 ? 'nose' : 'cabin'].push(errors);
    old.push(half[0] - left, half[0] - right, half[1] - top);
    fitted.push(...errors);
  }
  const sectionsMm = Object.fromEntries(Object.entries(groups).map(([name, xyz]) => [name, {
    widthPerSide: bounds(xyz.flatMap(([x,other]) => [x,other])),
    height: bounds(xyz.map(([, ,y]) => y)),
  }]));
  const tipMm = { tail: mm(tail - Math.min(...body.map(row => row[0]))), nose: mm(Math.max(...body.map(row => row[0])) - nose) };
  return { id, registrationYmm: mm(offset), slices: cuts.length, boxMaeMm: mm(mae(old)), hullMaeMm: mm(mae(fitted)), sectionsMm, tipMm };
}

// Regression limits in mm, expressed as review targets. The symmetric
// convex shell bridges the narrow waist between flared wheel arches. Tips
// include cosmetic lips below the floor and get their own allowance.
export function assertBudget({ id, boxMaeMm, hullMaeMm, sectionsMm, tipMm }) {
  assert(hullMaeMm <= 35 && hullMaeMm <= 0.30 * boxMaeMm, id + ' silhouette misses the mean error budget');
  for (const [zone, { widthPerSide, height }] of Object.entries(sectionsMm)) {
    assert(widthPerSide.under <= 60 && widthPerSide.over <= 85, id + ' ' + zone + ' X outside budget');
    assert(height.under <= 55 && height.over <= 40, id + ' ' + zone + ' Y outside budget');
  }
  for (const [end, delta] of Object.entries(tipMm))
    assert(Math.abs(delta) <= 90, id + ' ' + end + ' Z outside budget');
}

if (import.meta.main) {
  for (const id of pilots) {
    const result = await checkPilot(id);
    console.log(JSON.stringify(result));
    assertBudget(result);
  }
}
