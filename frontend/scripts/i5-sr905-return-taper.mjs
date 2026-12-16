// Disposable longitudinal refit of the main-source 4291 -> 3608 return.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {faceGradePct} from './i5-sr905-protected-cut-blend.mjs';
import {height, supportSampler} from './i5-sr905-receiver-fit.mjs';
import {returnSurface} from './i5-sr905-return-surface.mjs';

export const worldRevision = 'e5538aceb9724de52be45b7444d93a65ec425bff';
export function returnTaper() {
  const source = returnSurface(worldRevision);
  assert.equal(source.geometrySha256,'890081039bcb6ce0c56379962871c0aafcf9740b68713e357a770c48b6a22f86');
  const asset = path => JSON.parse(execFileSync('git', ['show',
    worldRevision + ':avenlab-server/src/assets/' + path], {maxBuffer:64*1024*1024}));
  const lane = asset('navigation/binational_practice.json').lanes[3608];
  const objects = asset('blocks/binational_practice_colliders.json').authored_layout.objects;
  const supports = source.sectorHandoff.edgeSupportReaders.map(({placementId, sourceIndex}) => {
    assert.equal(objects[sourceIndex].id, placementId);
    return {id:placementId, sample:supportSampler(objects[sourceIndex])};
  });
  const receiver = supports.find(({id}) => id === lane.road).sample;
  const original = source.triangles;
  const rows = [[original[0][0],original[0][2]]];
  for (let i=1; i<original.length; i+=2) rows.push(original[i].slice(1));
  // Continue the final upstream cross-section on its adjoining source face.
  const corners = original[63], plane = {corners,plan:corners.map(([x,,z])=>[x,z])};
  const lifted = rows.map((row,i) => i<=32 ? row :
    row.map(([x,,z]) => [x,height(plane,[x,z]),z]));
  const dx=lane.end.x-lane.start.x, dz=lane.end.z-lane.start.z;
  const length=Math.hypot(dx,dz), ux=dx/length, uz=dz/length;
  const start=rows.at(-1), extensionM=40;
  for (let step=1; step<=extensionM; step++) {
    const t=step/extensionM, blend=t*t*(3-2*t);
    lifted.push(start.map(([x,,z]) => {
      const point=[x+ux*step,z+uz*step];
      assert.ok((point[0]-lane.start.x)*ux+(point[1]-lane.start.z)*uz<=length,
        'taper exceeds receiver lane');
      const target=receiver(point);
      assert.ok(Number.isFinite(target),'taper left receiver pavement');
      const upper=height(plane,point);
      return [point[0],upper*(1-blend)+target*blend,point[1]];
    }));
  }
  const triangles=[];
  for (let i=1;i<lifted.length;i++) {
    const [a,b]=lifted[i-1], [c,d]=lifted[i];
    triangles.push([a,c,b],[b,c,d]);
  }
  const offsets = lifted.flatMap((row, i) => row.map(([x,y,z], side) => {
    if (i < rows.length) return y - rows[i][side][1];
    const heights = supports.map(({sample}) => sample([x,z])).filter(Number.isFinite);
    return y - Math.max(...heights);
  }));
  const maxOffset=Math.max(...offsets), edgeIndex=offsets.indexOf(maxOffset);
  return {fixtureId:'south-bay-i5-return-extended-taper-v1', worldRevision,
    worldId:source.worldId, sourceAdjacency:source.sourceAdjacency,
    collisionSha256:source.collisionSha256, navigationSha256:source.navigationSha256,
    parentGeometrySha256:source.geometrySha256, extensionM, triangles,
    geometrySha256:createHash('sha256').update(JSON.stringify(triangles)).digest('hex'),
    maxGradePct:Math.max(...triangles.map(faceGradePct)),
    minSampledEdgeOffsetM:Math.min(...offsets),maxSampledEdgeOffsetM:maxOffset,
    raisedEdgeWitness:{row:Math.floor(edgeIndex/2),edgeIndex:edgeIndex%2,point:lifted[Math.floor(edgeIndex/2)][edgeIndex%2]},
    status:'inactive-pending-lateral-tie-in-and-volume-review'};
}

if (import.meta.main) console.log(JSON.stringify(returnTaper(),null,2));
