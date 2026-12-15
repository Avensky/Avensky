// Disposable ownership study within the taper footprint. No installed mesh is written.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {edgeSplit, split} from './i5-sr905-edge-split.mjs';
import {area, triangles} from './i5-sr905-support-footprint.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';

export function terminalPartition(revision) {
  const parent = edgeSplit(revision, {gradeTransition:true});
  const bytes = execFileSync('git', ['show', revision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer:32*1024*1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), parent.collisionSha256);
  const objects = JSON.parse(bytes).authored_layout.objects;
  const freewayY = supportSampler(objects.find(o => o.id === parent.retainedRoadId));
  // Follow the directed off-ramp where the installed receiver footprints overlap.
  const receivers = ['bi-i5-905-ramp-0', 'bi-sr905-west-0'].map(id => {
    const object = objects.find(o => o.id === id);
    return {id, height:supportSampler(object), faces:triangles(object)};
  });
  const cuts = new Map();
  for (const receiver of receivers) for (const face of receiver.faces) {
    face.forEach((a,i) => {
      const b = face[(i+1)%3];
      cuts.set([a.join(','),b.join(',')].sort().join('|'), [a,b]);
    });
  }
  const faces = [];
  for (const [a,b,c] of parent.exterior) {
    const plan = [a,b,c].map(([x,,z]) => [x,z]);
    const dx=b[0]-a[0], dz=b[2]-a[2], ex=c[0]-a[0], ez=c[2]-a[2], det=dx*ez-dz*ex;
    const parentY = ([x,z]) => a[1] + ((x-a[0])*ez-(z-a[2])*ex)/det*(b[1]-a[1]) +
      (dx*(z-a[2])-dz*(x-a[0]))/det*(c[1]-a[1]);
    let polygons = [plan];
    for (const edge of cuts.values()) polygons = polygons.flatMap(poly => split(poly,...edge));
    for (const polygon of polygons) {
      const center = [0,1].map(i => polygon.reduce((sum,p) => sum+p[i],0)/polygon.length);
      const owner = receivers.find(receiver => receiver.height(center) !== undefined);
      for (let i=1; i+1<polygon.length; i++) {
        const face = [polygon[0],polygon[i],polygon[i+1]];
        if (area(face)<=1e-9) continue;
        // Every cut uses the same boundary height rule on either side.
        const vertices = face.map(p => [p[0], freewayY(p) ?? receivers[0].height(p) ??
          receivers[1].height(p) ?? parentY(p), p[1]]);
        faces.push({owner:owner?.id ?? 'widening', vertices});
      }
    }
  }
  return {fixtureId:'south-bay-i5-sr905-terminal-partition-v1', worldId:parent.worldId,
    revision, collisionSha256:parent.collisionSha256, sourceAdjacency:parent.sourceAdjacency,
    parentExteriorSha256:parent.exteriorSha256, faces,
    status:'inactive-pending-receiver-boundary-fit'};
}

if (import.meta.main) console.log(JSON.stringify(terminalPartition(process.argv[2]),null,2));
