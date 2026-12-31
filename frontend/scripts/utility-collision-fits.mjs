// Offline candidates only. The renderer, network and authoritative setup do not import this file.
import { readFile } from 'node:fs/promises';
import { Box3, Vector3 } from 'three';
import catalog from '../public/models/vehicles/catalog.json' with { type: 'json' };
import staging from '../../avenlab-server/src/assets/staging-test-vehicles.json' with { type: 'json' };
import { inspectPanelAsset } from './garage-panel-audit.mjs';
import { sampleBody } from './audit-road-breakaways.mjs';

// Measured full-detail models. Coordinates in metres from CHASSIS_ANCHOR, +Y up and +Z forward.
// body = half-width, floor Y, belt Y. Ends = tip Z, tip half-width, shoulder Z,
// optional tip Y and optional shoulder half-width.
// cabin = base half-width, rear Z, front Z. Roof adds the top Y as its last field.
// Leave light bars, antennas and mirrors out of the solid hull. Keep the Sierra bed low.
const profiles = {
  cx30: {
    body: [.935, -.695, .183], tail: [-2.16, .57, -1.83], nose: [2.15, .49, 1.8, -.08],
    cabin: [.79, -2.08, 1.02], roof: [.61, -1.6, .055, .675],
  },
  fortuner: {
    body: [.93, -.8, .27], tail: [-2.39, .51, -2.04], nose: [2.39, .48, 1.94, .075],
    cabin: [.8, -2.29, 1.16], roof: [.64, -2.08, .26, .79],
  },
  landcruiser: {
    body: [.966, -.82, .3], tail: [-2.46, .54, -2.08], nose: [2.45, .49, 2.08, .065],
    cabin: [.85, -2.33, 1.1], roof: [.69, -2.21, .49, .82],
  },
  sierra: {
    body: [1.035, -.92, .34], tail: [-2.92, .81, -2.51], nose: [2.9, .67, 2.4, .21],
    cabin: [.91, -.87, 1.7], roof: [.72, -.84, .89, .86],
  },
  enforcer: {
    body: [1, -.5353, .15], tail: [-2.23, .6, -1.84], nose: [2.22, .27, 1.64, -.174, .968],
    cabin: [.8, -2.14, 1.38], roof: [.53, -1.04, .22, .5353],
  },
  interceptor: {
    body: [1.02, -.497, .17], tail: [-2.22, .72, -1.86], nose: [2.22, .686, 1.6, -.18, .91],
    cabin: [.8, -2.08, 1.36], roof: [.53, -1.06, .27, .497],
  },
};

function pair(halfWidth, y, z) {
  return [[-halfWidth, y, z], [halfWidth, y, z]];
}

export function candidateHulls(id) {
  if (!Object.hasOwn(profiles, id)) return null;
  const { body: [width, floor, belt], tail, nose, cabin, roof } = profiles[id];
  const lower = [tail, nose].flatMap(([tip, end, shoulder, height = belt, half = width]) => [
    ...pair(end, floor, tip), ...pair(end, height, tip),
    ...pair(half, floor, shoulder), ...pair(half, belt, shoulder),
  ]);
  // Trim the cabin base at the swept rear corners so no horizontal ledge sticks out.
  const [base, rearZ, frontZ] = cabin;
  const [tip, end, shoulder] = tail;
  const rearWidth = Math.min(base, end + (width - end) * (rearZ - tip) / (shoulder - tip));
  const [top, back, front, y] = roof;
  const upper = [...pair(rearWidth, belt, rearZ), ...pair(base, belt, frontZ),
    ...pair(top, y, back), ...pair(top, y, front)];
  return { lower, upper };
}

export function utilityRoster(assets = catalog.assets, trials = staging) {
  const land = Object.entries(assets)
    .filter(([, a]) => a.group === 'land')
    .map(([id, a]) => ({ id, group: a.subgroup, url: a.model }));
  const ground = trials.map(({ id, fleetGroup, url }) => ({ id, group: fleetGroup, url }));
  return [...land, ...ground].flatMap(({ id, group, url }) => {
    if (/(^|[-_ ])(?:motorcycles?|motorbikes?|ninja)(?:[-_ ]|$)/i.test(group + ' ' + id))
      return [{ id, status: 'unsupported', reason: 'Needs a two-wheel and rider envelope.' }];
    if (!['suvs', 'pickups', 'police', 'truck', 'utility'].includes(group)) return [];
    if (Object.hasOwn(profiles, id)) return [{ id, url, status: 'pending' }];
    const reason = {
      'stage-forklift': 'Check the lift and fork sweep at the authored model yaw.',
      'stage-zbl-excavator': 'Check the swing, boom and bucket sweeps.',
      'stage-tatra-815': 'Check bed travel and load clearance.',
      'stage-semi-truck-white-trailer': 'Measure the tractor and trailer separately.',
    }[id] ?? 'Measure the cab, cargo or passenger compartment and service mirrors.';
    return [{ id, status: 'manual', reason }];
  });
}

const rounded = v => v.toArray().map(n => Number(n.toFixed(4)));

// Compare the projected top and side outlines against real triangle cuts in millimetres.
// For a convex hull, the extreme coordinate in a cut lies on a segment between its points.
function contourError(meshes, { lower, upper }) {
  const sections = sampleBody(meshes, Array.from({ length: 15 }, (_, i) => (i + 1) / 16), .27, .64);
  return sections.map(({ z, minX, maxX, topY }) => {
    let width = -Infinity, top = -Infinity;
    for (const hull of [lower, upper]) {
      for (const a of hull) for (const b of hull) {
        if (a[2] >= b[2] || a[2] * 1000 > z || b[2] * 1000 < z) continue;
        const t = (z / 1000 - a[2]) / (b[2] - a[2]);
        // The low band sees only the lower hull. The top spans both.
        if (hull === lower) width = Math.max(width, a[0] + t * (b[0] - a[0]));
        top = Math.max(top, a[1] + t * (b[1] - a[1]));
      }
    }
    if (![width, top].every(Number.isFinite)) throw Error('Missing hull section');
    const x = Math.round(width * 1000);
    return { z, minusX: x + minX, plusX: x - maxX, top: Math.round(top * 1000) - topY };
  });
}

function measure(root, width, hulls) {
  root.updateMatrixWorld(true);
  const anchor = root.getObjectByName('CHASSIS_ANCHOR')?.getWorldPosition(new Vector3());
  if (!anchor || anchor.length() > .0001) throw Error('Missing or displaced chassis anchor');
  const meshes = [];
  const bounds = new Box3(), probes = [new Box3(), new Box3()], point = new Vector3();
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.material.visible) return;
    meshes.push(mesh);
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(anchor);
      bounds.expandByPoint(point);
      // For these source digests the outboard clusters above the fenders are mirror tips.
      // Using only the exposed section avoids converting a door strike into a mirror hit.
      if (point.y > .09 && Math.abs(point.x) > width)
        probes[point.x < 0 ? 0 : 1].expandByPoint(point);
    }
  });
  const mirrors = probes.map((box, i) => {
    const size = box.getSize(new Vector3());
    if (box.isEmpty() || box.min.z <= 0 || size.x < .02 || size.y < .05 || size.z < .03 ||
        size.x > .3 || size.y > .3 || size.z > .3) throw Error('Ambiguous mirror cluster');
    if (i === 0) box.max.x = -width;
    else box.min.x = width;
    return { center: rounded(box.getCenter(new Vector3())), size: rounded(box.getSize(size)) };
  });
  const errorMm = contourError(meshes, hulls);
  const worst = axis => errorMm.reduce((a, b) => Math.abs(a[axis]) >= Math.abs(b[axis]) ? a : b);
  const review = ['minusX', 'plusX', 'top'].map(axis => {
    const row = worst(axis);
    return { axis, zMm: row.z, deviationMm: row[axis] };
  });
  return { size: rounded(bounds.getSize(new Vector3())), mirrors, errorMm, review };
}

export async function inspectUtility(entry, bytes) {
  const { id } = entry;
  if (entry.status !== 'pending' || !Object.hasOwn(profiles, id)) return entry;
  if (bytes.toString('ascii', 0, 4) !== 'glTF')
    return { id, status: 'unavailable', reason: 'Materialize the full-detail GLB with Git LFS.' };
  const hulls = candidateHulls(id);
  let fit;
  const checked = await inspectPanelAsset(bytes, id, (_, scene) => {
    fit = measure(scene, profiles[id].body[0], hulls);
  });
  if (checked.status !== 'matched' || !fit) return { id, status: 'manual', reason: checked.reason };
  return { id, sha256: checked.sha256, status: 'candidate', ...fit, hulls, breakaways: 'manual' };
}

if (import.meta.main) {
  const results = [];
  for (const entry of utilityRoster()) {
    if (entry.status !== 'pending') { results.push(entry); continue; }
    try {
      const source = new URL('../public' + entry.url, import.meta.url);
      results.push(await inspectUtility(entry, await readFile(source)));
    } catch (error) {
      results.push({ id: entry.id, status: 'unavailable', reason: error.code ?? error.message });
    }
  }
  console.log(JSON.stringify(results, null, 2));
  if (results.some(row => row.status === 'unavailable' ||
    (Object.hasOwn(profiles, row.id) && row.status !== 'candidate'))) process.exitCode = 1;
}
