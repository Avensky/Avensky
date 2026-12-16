// Disposable longitudinal refit of the main-source 4291 -> 3608 return.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {faceGradePct} from './i5-sr905-protected-cut-blend.mjs';
import {faces as pavementFaces, height, pavementIntervals, supportSampler} from './i5-sr905-receiver-fit.mjs';
import {receiverLaneSpacing, returnSurface} from './i5-sr905-return-surface.mjs';
import {area, intersection} from './i5-sr905-support-footprint.mjs';

export const worldRevision = 'e5538aceb9724de52be45b7444d93a65ec425bff';
const plan = face => face.map(([x,,z]) => [x,z]);

// Integrate an affine height difference over a convex overlap in plan.
export function fillVolume(polygon, rise) {
  let volume = 0;
  for (let i=1; i+1<polygon.length; i++) {
    const tri = [polygon[0],polygon[i],polygon[i+1]];
    const lifts = tri.map(rise);
    assert.ok(lifts.every(d => Number.isFinite(d) && d >= -1e-8), 'cut requires separate integration');
    volume += area(tri)*lifts.reduce((a,b)=>a+Math.max(0,b),0)/3;
  }
  return volume;
}

export function outwardSection(receiverObject,edge,opposite) {
  const outwardX=edge[0]-opposite[0], outwardZ=edge[2]-opposite[2];
  const width=Math.hypot(outwardX,outwardZ);
  const reach=Math.hypot(receiverObject.size[0],receiverObject.size[2])+width;
  const ray={start:{x:edge[0],z:edge[2]},end:{x:edge[0]+reach*outwardX/width,
    z:edge[2]+reach*outwardZ/width}};
  let fraction=0, boundaryY=null;
  for (const span of pavementIntervals(receiverObject,ray).sort((a,b)=>a.lo-b.lo)) {
    if (span.lo>fraction+1e-9) break;
    if (span.hi>fraction) { fraction=span.hi; boundaryY=span.endY; }
  }
  const runM=fraction*reach;
  const boundaryPoint=[edge[0]+fraction*reach*outwardX/width,boundaryY,
    edge[2]+fraction*reach*outwardZ/width];
  return {receiverId:receiverObject.id,runM,boundaryY,boundaryPoint,
    meanGradeToBoundaryPct:runM>0 ? 100*(boundaryY-edge[1])/runM : null};
}

// The constant signed grade attains this lower bound along the 1D section.
// Crossfall, smoothness and contact constraints may demand additional length.
export function fixedPlanGrade(entryY,boundaryY,approachM,outwardM,limitPct) {
  assert.ok([entryY,boundaryY,approachM,outwardM,limitPct].every(Number.isFinite));
  assert.ok(approachM>0 && outwardM>0 && limitPct>0);
  const runM=approachM+outwardM, rise=boundaryY-entryY;
  const grade=rise/runM;
  return {minPeakGradePct:100*Math.abs(grade), uniformGradeEdgeY:entryY+grade*approachM,
    additionalRunAtLimitM:Math.max(0,100*Math.abs(rise)/limitPct-runM)};
}

export function returnTaper() {
  const source = returnSurface(worldRevision);
  assert.equal(source.geometrySha256,'890081039bcb6ce0c56379962871c0aafcf9740b68713e357a770c48b6a22f86');
  const asset = path => JSON.parse(execFileSync('git', ['show',
    worldRevision + ':avenlab-server/src/assets/' + path], {maxBuffer:64*1024*1024}));
  const {lanes} = asset('navigation/binational_practice.json');
  const lane = lanes[3608];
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
  // Original faces have the same horizontal vertices. Beyond their terminal
  // row, split each new face at receiver triangle boundaries before integration.
  const asPlane = corners => ({corners, plan:plan(corners)});
  const receiverObject = objects.find(o => o.id === lane.road);
  const receiverPlanes = pavementFaces(receiverObject);
  const neighbor = lanes[3607], halfWidth = receiverLaneSpacing(neighbor,lane)/2;
  const corner = (point, sign) => [point.x-sign*uz*halfWidth, point.z+sign*ux*halfWidth];
  const [a,b,c,d] = [corner(neighbor.start,-1),corner(neighbor.start,1),
    corner(neighbor.end,-1),corner(neighbor.end,1)];
  let originalLiftM3=0, extensionLiftM3=0, neighborOverlapM2=0;
  for (const [i,face] of triangles.entries()) {
    const upper = asPlane(face);
    neighborOverlapM2 += area(intersection(upper.plan,[a,b,c])) + area(intersection(upper.plan,[b,c,d]));
    if (i<original.length) {
      const lower = asPlane(original[i]);
      assert.deepEqual(upper.plan,lower.plan);
      originalLiftM3 += fillVolume(upper.plan,p => height(upper,p)-height(lower,p));
    } else {
      let covered=0;
      for (const lower of receiverPlanes) {
        const overlap=intersection(upper.plan,lower.plan);
        if (area(overlap)<1e-10) continue;
        covered += area(overlap);
        extensionLiftM3 += fillVolume(overlap,p => height(upper,p)-height(lower,p));
      }
      assert.ok(Math.abs(covered-area(upper.plan))<1e-7,'incomplete receiver surface coverage');
    }
  }
  const witnessRow = lifted[Math.floor(edgeIndex/2)];
  const edge = witnessRow[edgeIndex%2], opposite = witnessRow[1-edgeIndex%2];
  const outwardTie=outwardSection(receiverObject,edge,opposite);
  // With the entry height, plan and receiver boundary fixed, changing only Y
  // cannot shorten the required drop. Sum the actual edge lengths through the
  // bend (a straight chord would overstate the minimum necessary grade).
  const fixedPlanRows=[];
  let approachM=0;
  for (let row=1; row<lifted.length; row++) {
    const [inner,outer]=lifted[row], previous=lifted[row-1][1];
    approachM+=Math.hypot(outer[0]-previous[0],outer[2]-previous[2]);
    if (row<33) continue;
    const section=outwardSection(receiverObject,outer,inner);
    assert.ok(section.runM>0 && Number.isFinite(section.boundaryY),'missing lateral receiver boundary');
    fixedPlanRows.push({row,approachM,outwardM:section.runM,
      ...fixedPlanGrade(lifted[0][1][1],section.boundaryY,approachM,section.runM,3)});
  }
  return {fixtureId:'south-bay-i5-return-extended-taper-v1', worldRevision,
    worldId:source.worldId, sourceAdjacency:source.sourceAdjacency,
    collisionSha256:source.collisionSha256, navigationSha256:source.navigationSha256,
    parentGeometrySha256:source.geometrySha256, extensionM, triangles,
    fixedPlanRows, originalLiftM3, extensionLiftM3, neighborLane:3607, neighborHalfWidthM:halfWidth, neighborOverlapM2, outwardTie,
    geometrySha256:createHash('sha256').update(JSON.stringify(triangles)).digest('hex'),
    maxGradePct:Math.max(...triangles.map(faceGradePct)),
    minSampledEdgeOffsetM:Math.min(...offsets),maxSampledEdgeOffsetM:maxOffset,
    raisedEdgeWitness:{row:Math.floor(edgeIndex/2),edgeIndex:edgeIndex%2,point:lifted[Math.floor(edgeIndex/2)][edgeIndex%2]},
    status:'inactive-pending-lateral-tie-in-and-volume-review'};
}

if (import.meta.main) console.log(JSON.stringify(returnTaper(),null,2));
