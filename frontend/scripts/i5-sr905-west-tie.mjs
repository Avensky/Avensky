// Offline game-geometry study on the pinned terminal approach.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {terminalPartition} from './i5-sr905-terminal-partition.mjs';

// Along any path of mesh edges, the height change cannot exceed the
// path length times the grade. Record a reproducible necessary residual.
function westTieWitness(points, faces, gradeLimit) {
  const neighbors = points.map(() => new Set());
  for (const face of faces) {
    for (const i of face) for (const j of face) if (i !== j) neighbors[i].add(j);
  }
  let worst = {minimumResidualM:0};
  for (const [anchor, start] of points.entries()) {
    if (!start.fixed) continue;
    const distances = points.map(() => Infinity);
    const via = new Map();
    const pending = new Set([anchor]);
    distances[anchor] = 0;
    while (pending.size) {
      let i;
      for (const j of pending) if (i === undefined || distances[j] < distances[i]) i = j;
      pending.delete(i);
      for (const j of neighbors[i]) {
        const length = Math.hypot(points[i].x-points[j].x, points[i].z-points[j].z);
        const distance = distances[i] + length;
        if (distance >= distances[j]) continue;
        distances[j] = distance;
        via.set(j,i);
        pending.add(j);
      }
    }
    for (const [i, p] of points.entries()) {
      if (p.target === null) continue;
      const heightDifference = Math.abs(start.y - p.target);
      const minimumResidualM = heightDifference - distances[i] * gradeLimit;
      if (minimumResidualM <= worst.minimumResidualM) continue;
      const pathXZ = [];
      for (let j=i; j !== undefined; j=via.get(j)) pathXZ.push([points[j].x,points[j].z]);
      worst = {minimumResidualM, pathXZ:pathXZ.reverse(), pathLengthM:distances[i], heightDifferenceM:heightDifference,
        fixedXYZ:[start.x,start.y,start.z], westSourceXYZ:[p.x,p.target,p.z]};
    }
  }
  return worst;
}

export function westTie(revision) {
  const parent = terminalPartition(revision, {fitApproach:true});
  const collision = execFileSync('git', ['show', revision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer:32*1024*1024});
  const objects = JSON.parse(collision).authored_layout.objects;
  const sample = id => supportSampler(objects.find(object => object.id === id));
  const west = sample('bi-sr905-west-0'), ramp = sample('bi-i5-905-ramp-0'), freeway = sample('bi-i5-0-1');
  const points = [], indices = new Map();
  const faces = parent.faces.map(({owner,vertices}) => vertices.map(([x,y,z]) => {
    const key = [x,z].map(n => n.toFixed(7)).join(',');
    if (!indices.has(key)) {
      indices.set(key, points.length);
      points.push({x,y,z,fixed:false,target:null});
    }
    const index = indices.get(key), p = points[index];
    assert.ok(Math.hypot(x-p.x,z-p.z)<2e-7 && Math.abs(y-p.y)<1e-7);
    if (freeway([x,z]) !== undefined || ramp([x,z]) !== undefined) p.fixed = true;
    if (owner === 'bi-sr905-west-0') {
      p.target = west([x,z]);
      assert.ok(Number.isFinite(p.target));
    }
    return index;
  }));

  // 10% is a disposable design constraint. No survey or vehicle limit is inferred.
  const gradeLimit = 0.10;
  const solver = fileURLToPath(new URL('./i5-sr905-west-tie.py', import.meta.url));
  const solution = JSON.parse(execFileSync('python3', [solver], {
    input:JSON.stringify({points,faces,gradeLimit}), encoding:'utf8',
  }));
  assert.equal(solution.heights.length, points.length);
  const fitted = parent.faces.map(({owner,vertices}, i) => ({
    owner, vertices:vertices.map(([x,,z],j) => [x,solution.heights[faces[i][j]],z]),
  }));
  return {...parent, fixtureId:'south-bay-i5-sr905-west-tie-v1', faces:fitted,
    gradeLimit, maxWestVertexResidualM:solution.residual,
    fixedEdgeWitness:westTieWitness(points, faces, gradeLimit),
    status:'inactive-pending-exterior-west-tie'};
}

if (import.meta.main) console.log(JSON.stringify(westTie(process.argv[2]),null,2));
