// Source-only full-footprint grade envelope for a future I-5 exit transition.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {terrainIndices} from '../src/worldBuilder/document/terrainGrid.ts';
import {area,intersection} from './i5-sr905-support-footprint.mjs';
import {firstPavementEntry,receiverFit} from './i5-sr905-receiver-fit.mjs';
import {profiledNavigation} from './i5-sr905-profiled-navigation.mjs';

function faces(object) {
  const points=object.terrain.points.map(point=>point.map((value,axis)=>
    object.position[axis]+value*object.size[axis]));
  const indices=terrainIndices(object.terrain), result=[];
  for(let i=0;i<indices.length;i+=3) {
    const corners=indices.slice(i,i+3).map(index=>points[index]);
    result.push({corners,plan:corners.map(([x,,z])=>[x,z])});
  }
  return result;
}

function height(face,[x,z]) {
  const [[ax,,az],[bx,,bz],[cx,,cz]]=face.corners;
  const determinant=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
  const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/determinant;
  const v=((bx-ax)*(z-az)-(bz-az)*(x-ax))/determinant;
  return (1-u-v)*face.corners[0][1]+u*face.corners[1][1]+v*face.corners[2][1];
}

function overlapSamples(upper,lower) {
  let areaM2=0;
  const samples=[];
  for(const top of faces(upper)) for(const bottom of faces(lower)) {
    const polygon=intersection(top.plan,bottom.plan), shared=area(polygon);
    if(shared<=1e-10) continue;
    areaM2+=shared;
    for(const plan of polygon) samples.push({plan,deltaM:height(top,plan)-height(bottom,plan)});
  }
  return {areaM2,samples};
}

function surfaceEnvelope(upper,freeway,lane,gradeLimit) {
  const overlap=overlapSamples(upper,freeway);
  assert.ok(overlap.samples.length,'expected shared pavement footprint');
  const dx=lane.end.x-lane.start.x,dz=lane.end.z-lane.start.z;
  const length=Math.hypot(dx,dz), unit=[dx/length,dz/length];
  const rows=overlap.samples.map(sample=>{
    const distanceBeforeLaneEndM=(lane.end.x-sample.plan[0])*unit[0]
      +(lane.end.z-sample.plan[1])*unit[1];
    return {...sample,distanceBeforeLaneEndM,
      requiredStartBeforeLaneEndM:distanceBeforeLaneEndM+Math.max(0,sample.deltaM)/gradeLimit};
  });
  const limiting=rows.reduce((best,row)=>row.requiredStartBeforeLaneEndM>
    best.requiredStartBeforeLaneEndM?row:best);
  return {id:upper.id,overlapM2:overlap.areaM2,fullWidthVertices:rows.length,limiting};
}

export function transitionEnvelope(revision,{gradeLimitPct=12}={}) {
  assert.ok(gradeLimitPct>0 && gradeLimitPct<=12);
  const fit=receiverFit(revision), profile=profiledNavigation(revision);
  const read=path=>JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:32*1024*1024}));
  const objects=read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const lanes=read('navigation/binational_practice.json').lanes;
  const from=lanes[3600], to=profile.overlay.replaceLanes.find(row=>row.laneIndex===4290).lane;
  assert.ok(from.next.includes(4290) && from.to===to.from);
  const source=id=>objects.find(object=>object.id===id);
  const replacement=id=>fit.replacements.find(object=>object.id===id)??source(id);
  const freeway=source(from.road), west=replacement('bi-sr905-west-0');
  const ramp=replacement(to.road), gradeLimit=gradeLimitPct/100;
  const surfaces=[west,ramp].map(object=>surfaceEnvelope(object,freeway,from,gradeLimit));
  const limiting=surfaces.map(surface=>surface.limiting).reduce((best,row)=>
    row.requiredStartBeforeLaneEndM>best.requiredStartBeforeLaneEndM?row:best);
  const dx=from.end.x-from.start.x,dz=from.end.z-from.start.z,length=Math.hypot(dx,dz);
  const start={x:from.end.x-dx/length*limiting.requiredStartBeforeLaneEndM,
    z:from.end.z-dz/length*limiting.requiredStartBeforeLaneEndM};
  const entry=firstPavementEntry(west,from);
  return {candidateId:'south-bay-i5-sr905-upstream-transition-envelope-v1',revision,
    collisionOverlaySha256:fit.candidateSha256,
    navigationOverlaySha256:profile.navigationOverlaySha256,
    connectionId:'south-bay-i5-sr905-control-v1:i5-to-sr905',movement:[3600,4290],
    gradeLimitPct,startBeforeLaneEndM:limiting.requiredStartBeforeLaneEndM,
    startPlan:start,firstReceiverEntryBeforeLaneEndM:entry.distanceToLaneEndM,
    startsUpstreamOfReceiver:limiting.requiredStartBeforeLaneEndM>entry.distanceToLaneEndM,
    surfaces,status:'source-envelope-needs-disposable-geometry'};
}

if(import.meta.main) console.log(JSON.stringify(transitionEnvelope(process.argv[2]),null,2));
