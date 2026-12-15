// Disposable parent/strip ownership trial on the pinned authored geometry.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {objectHeight} from './i5-sr905-receiver-fit.mjs';
import {area, intersectionArea} from './i5-sr905-support-footprint.mjs';
import {protectedCutBlend} from './i5-sr905-protected-cut-blend.mjs';
import {upstreamReturn} from './i5-sr905-upstream-return.mjs';

const plan = ([x,,z]) => [x,z];
const footprint = polygon => area(polygon.map(plan));
const side = (a,b,p) => (b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);

// Split a convex parent polygon without changing its height plane.
function split(polygon, a, b, winding) {
  const inside=[], outside=[];
  let previous=polygon.at(-1);
  for(const point of polygon) {
    const first=winding*side(a,b,previous), last=winding*side(a,b,point);
    if(first*last < 0) {
      const t=first/(first-last);
      const crossing=previous.map((v,i)=>v+t*(point[i]-v));
      inside.push(crossing);
      outside.push(crossing);
    }
    if(last>=0) inside.push(point);
    if(last<=0) outside.push(point);
    previous=point;
  }
  return {inside,outside};
}

export function downstreamOwnership(revision) {
  const parent=protectedCutBlend(revision);
  const {downstreamStrip:strip}=upstreamReturn(revision);
  const [a,d,b]=strip.faces[0], c=strip.faces[1][2];
  const perimeter=[a,d,c,b];
  const winding=Math.sign(side(a,d,c));
  assert.ok(perimeter.every((p,i)=>winding*side(p,perimeter[(i+1)%4],perimeter[(i+2)%4])>0));
  const retained=[];
  for(const [parentIndex,face] of parent.triangles.entries()) {
    let remainder=face;
    for(let i=0;i<4 && remainder.length>=3;i++) {
      const {inside,outside}=split(remainder,perimeter[i],perimeter[(i+1)%4],winding);
      for(let j=1;j+1<outside.length;j++) {
        const triangle=[outside[0],outside[j],outside[j+1]];
        if(footprint(triangle)>1e-10) retained.push({parentIndex,triangle});
      }
      remainder=inside;
    }
  }
  const remainingAreaM2=retained.reduce((sum,row)=>sum+footprint(row.triangle),0);
  const residualOverlapM2=retained.reduce((sum,row)=>sum+strip.faces.reduce((n,face)=>
    n+intersectionArea(row.triangle.map(plan),face.map(plan)),0),0);

  // Evaluate only shared cut edges. Both surfaces are affine along each segment.
  let maxSeam=null;
  for(const {parentIndex,triangle} of retained) for(let i=0;i<3;i++) {
    const p=triangle[i], q=triangle[(i+1)%3];
    for(let j=0;j<4;j++) {
      const start=perimeter[j], end=perimeter[(j+1)%4];
      if(Math.max(Math.abs(side(start,end,p)),Math.abs(side(start,end,q)))>1e-8) continue;
      const dx=end[0]-start[0], dz=end[2]-start[2], length2=dx*dx+dz*dz;
      const parameter=v=>((v[0]-start[0])*dx+(v[2]-start[2])*dz)/length2;
      const s=parameter(p), t=parameter(q);
      const low=Math.max(0,Math.min(s,t)), high=Math.min(1,Math.max(s,t));
      if(high-low<1e-9) continue;
      for(const u of [low,high]) {
        const stripY=start[1]+u*(end[1]-start[1]), parentY=p[1]+(q[1]-p[1])*(u-s)/(t-s);
        const gapM=Math.abs(stripY-parentY);
        if(!maxSeam || gapM>maxSeam.gapM) maxSeam={gapM,parentIndex,perimeterEdge:j,
          x:start[0]+u*dx,z:start[2]+u*dz,stripY,parentY};
      }
    }
  }
  assert.ok(maxSeam,'expected shared pavement perimeter');
  const map=JSON.parse(execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024}));
  const freewayId='bi-i5-0-1';
  const freeway=map.authored_layout.objects.find(o=>o.id===freewayId);
  const freewayY=objectHeight(freeway,[maxSeam.x,maxSeam.z]);
  // On this side D is fixed to the protected west ribbon. A continuous
  // correction that also meets I-5 must absorb the full drop before the seam.
  assert.equal(maxSeam.perimeterEdge,1,'recheck the controlling section after a perimeter change');
  const runM=Math.hypot(maxSeam.x-d[0],maxSeam.z-d[2]);
  const dropM=d[1]-freewayY;
  const sideConstraint={start:d,runM,dropM,minimumPeakGradePct:100*Math.abs(dropM)/runM,
    requiredRunM:100*Math.abs(dropM)/parent.trialGradeLimitPct,limitPct:parent.trialGradeLimitPct};
  return {fixtureId:'south-bay-i5-sr905-trimmed-parent-v1',revision,worldId:parent.worldId,
    sourceAdjacency:parent.sourceAdjacency,collisionSha256:parent.collisionSha256,
    parentSha256:parent.geometrySha256,stripSha256:strip.geometrySha256,retained,stripFaces:strip.faces,
    removedAreaM2:parent.areaM2-remainingAreaM2,residualOverlapM2,maxSeam,freewayAtSeam:{id:freewayId,y:freewayY},sideConstraint,status:'inactive-source-study'};
}

if(import.meta.main) console.log(JSON.stringify(downstreamOwnership(process.argv[2]),null,2));
