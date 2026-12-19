import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {relocatedWestTie} from './i5-sr905-relocated-west-tie.mjs';
import {area, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';

const revision='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const plan=face=>face.map(([x,,z])=>[x,z]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6, a+' versus '+b);

test('relocated end caps meet the source while the side tie remains unresolved',()=>{
  const study=relocatedWestTie(revision);
  const bytes=execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  const objects=JSON.parse(bytes).authored_layout.objects;
  const get=id=>objects.find(o=>o.id===id);
  const west=get(study.receiverId);
  const westMesh=triangles(west), sourceY=supportSampler(west);
  assert.deepEqual(study.sourceAdjacency,[3602,4290]);
  assert.equal(study.surface.length,24);
  let largestGrade=0, totalArea=0;
  const earlier=[];
  for(const face of study.surface) {
    const [a,b,c]=face;
    const [dx,dy,dz]=b.map((v,k)=>v-a[k]), [ex,ey,ez]=c.map((v,k)=>v-a[k]);
    const projected=plan(face), size=area(projected);
    near(size,1.75);
    assert.ok(dx*ez-dz*ex<0,'upward collision winding');
    largestGrade=Math.max(largestGrade,Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)/(2*size));
    for(const other of earlier) near(intersectionArea(projected,other),0);
    earlier.push(projected);
    totalArea+=size;
  }
  near(totalArea,42);
  near(largestGrade,0.085117137);
  for(const size of Object.values(study.fixedOverlapM2)) near(size,0);
  for(const face of study.retainedWest) {
    for(const [x,y,z] of face) near(y,sourceY([x,z]));
    for(const strip of earlier) near(intersectionArea(plan(face),strip),0);
    for(const other of study.retainedWest.slice(0,study.retainedWest.indexOf(face))) {
      near(intersectionArea(plan(face),plan(other)),0);
    }
  }
  near(westMesh.reduce((sum,f)=>sum+area(f),0)-study.retainedWest.reduce((sum,f)=>sum+area(plan(f)),0),study.removedAreaM2);
  near(study.removedAreaM2,23.40537825);

  // Check every linear span of each cap, including any source-face boundary.
  function verifyCap(a,b,object) {
    const hit=supportSampler(object), edge=plan([a,b]);
    const dx=b[0]-a[0], dz=b[2]-a[2];
    const intervals=[];
    for(const tri of triangles(object)) {
      let lo=0, hi=1;
      for(const [i,p] of tri.entries()) {
        const q=tri[(i+1)%3], r=tri[(i+2)%3];
        const signed=v=>(q[0]-p[0])*(v[1]-p[1])-(q[1]-p[1])*(v[0]-p[0]);
        const scale=Math.sign(signed(r))/Math.hypot(q[0]-p[0],q[1]-p[1]);
        // The freeway cap lies on its outer edge, to floating-point precision.
        const from=signed(edge[0])*scale+1e-9, to=signed(edge[1])*scale+1e-9;
        if(from<0 && to<0) { hi=-1; break; }
        if(from<0) lo=Math.max(lo,from/(from-to));
        if(to<0) hi=Math.min(hi,from/(from-to));
      }
      if(lo>hi) continue;
      intervals.push([lo,hi]);
      for(const t of [lo,hi]) near(a[1]+(b[1]-a[1])*t,hit([a[0]+dx*t,a[2]+dz*t]));
    }
    let covered=0;
    for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])) {
      assert.ok(lo<=covered+1e-9);
      covered=Math.max(covered,hi);
    }
    near(covered,1);
  }
  verifyCap(study.surface[0][0],study.surface[0][1],get('bi-i5-0-1'));
  verifyCap(study.surface.at(-1)[1],study.surface.at(-1)[2],west);
  near(study.sideStep.absoluteM,0.580185477);
  const [x,y,z]=study.sideStep.xyz;
  near(sourceY([x,z])-y,study.sideStep.absoluteM);
  assert.equal(study.status,'isolated-cross-section-pending-side-joins');
});
