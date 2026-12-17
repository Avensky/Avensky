// Run with Node 24 and pulled full GLBs. This checks the visible silhouette
// against the fitted solids. Wheel contact and ramp clearance need Rapier tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, PropertyBinding, Vector3 } from 'three';
import staging from '../../avenlab-server/src/assets/staging-test-vehicles.json' with { type: 'json' };
import { vehicleModelUrl } from '../src/vehicles/assetCatalog.ts';
import { createSupraVisualRig } from '../src/vehicles/tools/supraVisualRig.ts';
import { measureVisualReference, solveVisualAlignment } from '../src/vehicles/tools/visualAlignment.ts';
import { loadVehicleGeometry } from './load-vehicle-geometry.mjs';
import { meshIslands } from './audit-road-breakaways.mjs';

const rust = name => readFileSync(new URL('../../avenlab-server/src/' + name + '.rs', import.meta.url), 'utf8')
  .replace(/\/\/[^\n]*/g, '');
const configs = rust('vehicle_setup');
const profiles = rust('road_hulls');
const pilots = ['ae86', 'brz', 'camaro', 'supra', 'supra-1998'];
const mk4 = staging.find(v => v.id === 'stage-supra-1998');

// Fixed underfloor primitives and triangle counts in the installed models.
// Keep tires, suspension, mufflers, splitters and painted skirts out of the
// comparison. The AE86 trim and GR base also contain panels above the floor,
// so trace from underneath and retain the first triangle at each sample.
const floorMeshes = {
  ae86: [/^Plane012$/, 29888],
  brz: [/^BODY_CHASSIS$/, 1160],
  camaro: [/^CHASSIS$/, 868],
  supra: [/^tKit6_Base_/, 1116],
  'supra-1998': [/^body002_4$/, 1448],
};
const floorColumns = [-.5, -.4, -.3, -.2, -.1, 0, .1, .2, .3, .4, .5];

// Accept numeric literals only. A change to how the profiles are authored
// should fail loudly and require a fresh review of the audit.
function config(name) {
  const block = configs.match(new RegExp('pub const ' + name + '\\s*:\\s*VehicleConfig\\s*=\\s*VehicleConfig\\s*\\{([\\s\\S]*?)\\n\\};'))?.[1];
  assert(block, 'Missing VehicleConfig ' + name);
  const parent = block.match(/\.\.([A-Z0-9_]+)/)?.[1];
  const fields = parent ? config(parent) : {};
  for (const [, key, value] of block.matchAll(/(wheel_y|wheel_radius|front_axle_z|rear_axle_z|suspension_rest_length|suspension_max_length|suspension_sag|chassis_half_extents|chassis_com_offset)\s*:\s*(\[[^\]]+\]|[^,]+),/g))
    fields[key] = value.startsWith('[') ? value.slice(1, -1).split(',').map(Number) : Number(value);
  return fields;
}

export function pilotHull(id) {
  assert(pilots.includes(id), 'Unknown road pilot ' + id);
  const name = id === 'supra' ? 'grsupra' : id.replace('-', '');
  const match = [...profiles.matchAll(/Self::(\w+)\s*=>\s*Profile\s*\{([^}]+)\}/g)]
    .find(([, key]) => key.toLowerCase() === name);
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
  const belly = JSON.parse(match[2].match(/belly\s*:\s*(\[[^\]]+\])/u)?.[1] ?? 'null');
  assert(belly?.length === 2 && belly.every(x => Number.isFinite(x) && x >= 0), 'Invalid floor on ' + id);
  const profile = { body: rows('body', 5), cabin: rows('cabin', 3), centerX, belly };
  if (id === 'supra-1998') {
    // staging_test_config uses the catalog dimensions and authored origin.
    assert.equal(mk4.url, vehicleModelUrl(id));
    assert(!mk4.modelYaw, 'Recheck staging model axes');
    const [w, h, l] = mk4.dimensions;
    return { ...profile, half: [w * 0.46, (h - mk4.clearance) / 2, l * 0.49],
      ride: mk4.originY, radius: mk4.wheelRadius, offsetY: 0, frontAxle: mk4.frontAxle, rearAxle: mk4.rearAxle };
  }
  const c = config(id.toUpperCase());
  const ride = c.wheel_radius - c.wheel_y + c.suspension_rest_length + c.suspension_max_length - c.suspension_sag;
  const half = c.chassis_half_extents;
  assert.deepEqual(c.chassis_com_offset, [0, id === 'supra' ? -0.08 : 0, 0], 'Recheck chassis origin');
  assert(Number.isFinite(ride) && half.length === 3 && half.every(v => v > 0));
  return { ...profile, half, ride, radius: c.wheel_radius, offsetY: c.chassis_com_offset[1],
    frontAxle: c.front_axle_z, rearAxle: c.rear_axle_z };
}

// Match the live chassis frame. The GR Supra's collider sits 80 mm below it.
export function pilotVertices({body, cabin, half, centerX, offsetY, belly, frontAxle, rearAxle}) {
  const pair = (x, y, z) => [[centerX - x, y + offsetY, z], [centerX + x, y + offsetY, z]];
  const shell = body.flatMap(([z, width, shoulder, upper, top]) => [
    ...pair(width, -half[1], z), ...pair(width, shoulder, z), ...pair(upper, top, z),
  ]);
  if (belly[0]) for (const z of [rearAxle, frontAxle])
    shell.push(...pair(belly[1], -half[1] - belly[0], z));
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

function registeredBody(scene, id, hull) {
  if (id === 'supra-1998') {
    // StagingTestVehicleModel translates the whole model by -originY. Its
    // authored wheel centers sit below the physics radius. Do not auto-align.
    assert.equal(mk4.wheels.length, 4, 'Missing staging wheel definitions');
    for (const wheel of mk4.wheels) {
      const root = scene.getObjectByName(wheel.name) ?? scene.getObjectByName(PropertyBinding.sanitizeNodeName(wheel.name));
      assert(root, 'Missing staging wheel ' + wheel.name);
      const center = new Box3().setFromObject(root, true).getCenter(new Vector3());
      assert(center.distanceTo(new Vector3(...wheel.center)) < 0.002, 'Staging wheel reference changed ' + wheel.name);
      assert(Math.abs(center.z - (wheel.steers ? mk4.frontAxle : mk4.rearAxle)) < 0.002, 'Recheck A80 axle');
      root.removeFromParent();
    }
    return { scene, offsetY: -mk4.originY };
  }
  let wheels;
  if (id === 'supra') {
    // The GR GLB nests three corners under one wheel. Split them as in play.
    const rig = createSupraVisualRig(scene);
    scene = rig.vehicleVisualRoot;
    wheels = rig.wheelAssemblies.map(w => w?.carrier);
    wheels.forEach((w, i) => assert(Math.abs(w?.position.z - (i < 2 ? hull.frontAxle : hull.rearAxle)) < 0.002, 'Recheck GR Supra axle'));
  } else {
    wheels = ['FL', 'FR', 'RL', 'RR'].map(corner => scene.getObjectByName(
      id === 'camaro' ? corner + '_TIRE' : (id === 'brz' ? 'WHEEL_' : 'Wheel_') + corner));
  }
  const reference = measureVisualReference(scene, scene, wheels);
  assert.equal(reference.samples, 4, 'Missing stock wheel geometry for ' + id);
  const { offset } = solveVisualAlignment(reference, {
    nominal_wheel_center_y: hull.radius - hull.ride, wheel_radius: hull.radius, chassis_offset: [0, hull.offsetY, 0],
  });
  return { scene, offsetY: offset[1] };
}

function sections(model, id, hull) {
  const { scene, offsetY } = registeredBody(model, id, hull);
  scene.updateWorldMatrix(true, true);
  const halfLength = hull.half[2], step = halfLength / 20;
  // Exclude the last 5% at either end from width/top statistics where even
  // millimetres of tip rounding can swamp a section. Check Z tips separately.
  const cuts = Array.from({length: 39}, (_, i) => ({
    z: (i - 19) * step, left: -Infinity, right: -Infinity, top: -Infinity,
  }));
  // Use the central two thirds of the wheelbase to avoid the recesses
  // for the wheels. Check the complete axle-to-axle solid in Rapier too.
  const inset = (hull.frontAxle - hull.rearAxle) / 6;
  for (const cut of cuts)
    if (cut.z >= hull.rearAxle + inset && cut.z <= hull.frontAxle - inset)
      cut.floor = floorColumns.map(() => Infinity);
  let tail = Infinity, nose = -Infinity, floorSources = 0;
  const point = new Vector3();
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    // Both rear decks share a primitive with the high wing. Preserve the GR
    // quarter panels and deck, and omit only the A80's separate wing island.
    const grDeck = id === 'supra' && mesh.name.startsWith('tWing6a_Paint_');
    const mk4Deck = id === 'supra-1998' && mesh.name === 'boot_ok001_2';
    if (!grDeck && /MIRROR|WING|SPOILER|^BODY_FIN$|^Mesh(142|143|151|154)_/i.test(mesh.name)) return;
    for (let node = mesh; node; node = node.parent)
      if (/^(Wheel_(FL|FR|RL|RR)|(FL|FR|RL|RR)_(TIRE|RIM|ROTOR))$/i.test(node.name)) return;
    const { attributes: { position }, index } = mesh.geometry;
    const floorSource = floorMeshes[id][0].test(mesh.name);
    if (floorSource) {
      assert.equal((index?.count ?? position.count) / 3, floorMeshes[id][1], 'Recheck underbody of ' + id);
      floorSources++;
    }
    const points = [];
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      point.y += offsetY;
      points.push(point.clone());
      tail = Math.min(tail, point.z);
      nose = Math.max(nose, point.z);
    }
    // Intersect the edges of the real triangles with each slice. Counting
    // nearby vertices alone misses long hood, door and windshield faces.
    const trim = id === 'ae86' && mesh.name === 'Plane012_5';
    const floor = hull.offsetY - hull.half[1];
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
        if (floorSource && cut.floor && near.x !== far.x) {
          for (let j = 0; j < floorColumns.length; ++j) {
            const t = (hull.centerX + floorColumns[j] - near.x) / (far.x - near.x);
            if (t >= 0 && t <= 1)
              cut.floor[j] = Math.min(cut.floor[j], near.y + t * (far.y - near.y));
          }
        }
        // Preserve the original side and roof measurement band. Measure
        // the low floor separately above, before clipping away the skirts.
        const low = near.y < far.y ? near : far, high = low === near ? far : near;
        if (high.y < floor) continue;
        if (low.y < floor) low.lerp(high, (floor - low.y) / (high.y - low.y));
        cut.top = Math.max(cut.top, high.y);
        // AE86 mirror housings share the trim mesh. Only use its lower
        // section for width, retaining the uninterrupted painted doors.
        if (trim && high.y > 2 * hull.radius - hull.ride) continue;
        // These housings share paint primitives with the doors. Ignore the
        // mirror bands for width only and keep all glazing for height.
        if (id === 'supra' && z > 0.04 && z < 0.24 && low.y - offsetY > 0.80) continue;
        if (id === 'supra-1998' && z > 0.20 && z < 0.37 && low.y - offsetY > 0.62) continue;
        cut.left = Math.max(cut.left, near.x, far.x);
        cut.right = Math.max(cut.right, -near.x, -far.x);
      }
    }
    const vertex = i => points[index ? index.getX(i) : i];
    let ranges = [[0, (index?.count ?? position.count) / 3]];
    if (grDeck || mk4Deck) {
      const islands = meshIslands(mesh);
      const kept = islands.filter(p => grDeck ? [1988, 1148, 1119].includes(p.triangles) : p.triangles !== 1194);
      assert.equal(kept.length, grDeck ? 3 : islands.length - 1, 'Recheck rear deck islands for ' + id);
      ranges = kept.flatMap(p => p.ranges);
    }
    for (const [start, end] of ranges) {
      for (let i = start * 3; i < end * 3; i += 3)
        slice(vertex(i), vertex(i+1), vertex(i+2));
    }
  });
  assert.equal(floorSources, 1, 'Ambiguous or missing fixed floor on ' + id);
  return { cuts, tail, nose, offset: offsetY };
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
    old.push(half[0] - left, half[0] - right, hull.offsetY + half[1] - top);
    fitted.push(...errors);
  }
  const sectionsMm = Object.fromEntries(Object.entries(groups).map(([name, xyz]) => [name, {
    widthPerSide: bounds(xyz.flatMap(([x,other]) => [x,other])),
    height: bounds(xyz.map(([, ,y]) => y)),
  }]));
  const tipMm = { tail: mm(tail - Math.min(...body.map(row => row[0]))), nose: mm(Math.max(...body.map(row => row[0])) - nose) };
  const floor = Math.min(...shell.map(p => p[1]));
  const base = shell.filter(p => p[1] === floor), gaps = [], previous = [];
  for (const cut of cuts) if (cut.floor) {
    if (process.argv.includes('--details')) console.log(id, 'Floor Z', mm(cut.z), cut.floor.map(y => mm(y + hull.ride)).join(' '));
    const left = support(base, cut.z, 0), right = -support(base, cut.z, 0, -1);
    for (const [i, y] of cut.floor.entries()) {
      const x = hull.centerX + floorColumns[i];
      assert(Number.isFinite(y) && x >= right && x <= left, id + ' missing floor at ' + x + ', ' + cut.z);
      gaps.push(floor - y);
      previous.push(hull.offsetY - half[1] - y);
    }
  }
  const underbody = {
    samples: gaps.length, floorMm: mm(hull.ride + floor),
    previousMaeMm: mm(mae(previous.map(Math.abs))), fittedMaeMm: mm(mae(gaps.map(Math.abs))),
    maxGapMm: mm(Math.max(0, ...gaps)), maxOverlapMm: mm(Math.max(0, ...gaps.map(x => -x))),
  };
  return { id, registrationYmm: mm(offset), slices: cuts.length, boxMaeMm: mm(mae(old)), hullMaeMm: mm(mae(fitted)), sectionsMm, tipMm, underbody };
}

// Regression limits in mm, expressed as review targets. The symmetric
// convex shell bridges the narrow waist between flared wheel arches. Tips
// include cosmetic lips below the floor and get their own allowance.
export function assertBudget({ id, boxMaeMm, hullMaeMm, sectionsMm, tipMm, underbody }) {
  assert(underbody.samples >= 120 && underbody.floorMm >= 50, id + ' missing floor coverage');
  assert(underbody.maxGapMm <= 25 && underbody.maxOverlapMm <= 125, id + ' floor outside measured envelope');
  assert(underbody.fittedMaeMm <= 55 && underbody.fittedMaeMm <= underbody.previousMaeMm, id + ' underbody fit regressed');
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
