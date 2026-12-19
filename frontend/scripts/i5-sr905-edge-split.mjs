// Disposable triangle mesh for the widening outside the installed I-5 pavement.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {earlyTaper} from './i5-sr905-early-taper.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {area, triangles} from './i5-sr905-support-footprint.mjs';

// Cut both halves at the same point. Using the same lines on every source
// face also splits adjacent faces at matching stations.
export function split(polygon,a,b) {
  const side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  const halves=[[],[]];
  let previous=polygon.at(-1), before=side(previous);
  for (const point of polygon) {
    const after=side(point);
    if (before*after<0) {
      const t=before/(before-after);
      const crossing=previous.map((v,i)=>v+t*(point[i]-v));
      for (const half of halves) half.push(crossing);
    }
    if (after>=0) halves[0].push(point);
    if (after<=0) halves[1].push(point);
    previous=point;
    before=after;
  }
  return halves.filter(half=>area(half)>1e-9);
}

// Interpolate height between the retained pavement and the last cross-section.
function nearestOnSegment([x,z], [a,b]) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.max(0, Math.min(1, ((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
  const point=[a[0]+t*dx, a[1]+t*dz];
  return {point, distance:Math.hypot(x-point[0], z-point[1])};
}

function transitionSampler(edges, patch, freewayY, taperY) {
  const terminal=patch.terrain.points.slice(-2).map(p =>
    [0,2].map(axis=>patch.position[axis]+patch.size[axis]*p[axis]));
  return point => {
    let pavement;
    for (const edge of edges.values()) {
      const hit=nearestOnSegment(point,edge);
      if (!pavement || hit.distance<pavement.distance) pavement=hit;
    }
    const end=nearestOnSegment(point,terminal);
    const t=pavement.distance/(pavement.distance+end.distance);
    const blend=t*t*(3-2*t);
    const startY=freewayY(pavement.point), endY=taperY(end.point);
    assert.ok(Number.isFinite(startY) && Number.isFinite(endY));
    return startY+(endY-startY)*blend;
  };
}

export function edgeSplit(revision, {gradeTransition=false}={}) {
  const control=earlyTaper(revision,{fitSupport:true});
  const bytes=execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  const world=JSON.parse(bytes);
  const freeway=world.authored_layout.objects.find(o=>o.id===control.sourceRoad);
  const freewayY=supportSampler(freeway), taperY=supportSampler(control.patch);
  const edges=new Map();
  for (const face of triangles(freeway)) for (const [i,a] of face.entries()) {
    const b=face[(i+1)%3];
    edges.set([a.join(','),b.join(',')].sort().join('|'),[a,b]);
  }
  const exteriorY=gradeTransition ? transitionSampler(edges,control.patch,freewayY,taperY) : taperY;
  let installedAreaM2=0, exteriorAreaM2=0;
  const exterior=[];
  for (const face of triangles(control.patch)) {
    let pieces=[face];
    for (const [a,b] of edges.values()) pieces=pieces.flatMap(p=>split(p,a,b));
    for (const polygon of pieces) {
      const center=[0,1].map(i=>polygon.reduce((n,p)=>n+p[i],0)/polygon.length);
      if (freewayY(center)!==undefined) {
        installedAreaM2+=area(polygon);
        continue;
      }
      for (let i=1;i+1<polygon.length;i++) {
        const triangle=[polygon[0],polygon[i],polygon[i+1]];
        const a=area(triangle);
        if (a<=1e-9) continue;
        exteriorAreaM2+=a;
        exterior.push(triangle.map(p=>{
          const y=freewayY(p)??exteriorY(p);
          assert.ok(Number.isFinite(y));
          return [p[0],y,p[1]];
        }));
      }
    }
  }
  return {fixtureId:gradeTransition ? 'south-bay-i5-sr905-graded-edge-v1' : 'south-bay-i5-sr905-edge-split-v1',revision,sourceAdjacency:control.sourceAdjacency,
    worldId:world.map_id, collisionSha256:createHash('sha256').update(bytes).digest('hex'),
    retainedRoadId:freeway.id, parentPatchSha256:control.patchSha256,
    exteriorSha256:createHash('sha256').update(JSON.stringify(exterior)).digest('hex'),
    installedAreaM2,exteriorAreaM2,exterior,
    status:'inactive-pending-terminal-transition'};
}

if (import.meta.main) console.log(JSON.stringify(edgeSplit(process.argv[2],{gradeTransition:process.argv[3]==='--grade-transition'}),null,2));
