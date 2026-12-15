import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {area, intersection, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {relocatedWestTie} from './i5-sr905-relocated-west-tie.mjs';
import {westSideTransition} from './i5-sr905-west-side-transition.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const plan = face => face.map(([x,,z]) => [x,z]);
const near = (value,expected) => assert.ok(Math.abs(value-expected)<1e-6, value+' versus '+expected);

for (const protectRamp of [false,true]) test(protectRamp ? 'revised strip preserves the ramp overlap and isolates the approach grade' :
  'west lateral transition closes both supported seams and exposes the ramp conflict', t => {
  const control = relocatedWestTie(revision), candidate = westSideTransition(revision,{protectRamp});
  if (protectRamp) {
    assert.deepEqual(candidate.surface.map(plan),control.surface.map(plan));
    assert.deepEqual(candidate.surface[0].slice(0,2),control.surface[0].slice(0,2));
    assert.deepEqual(candidate.surface.at(-1).slice(1),control.surface.at(-1).slice(1));
    for (const [a,b,c] of candidate.surface) {
      const [dx,dy,dz]=b.map((v,i)=>v-a[i]), [ex,ey,ez]=c.map((v,i)=>v-a[i]);
      assert.ok(Math.hypot(dy*ez-dz*ey,dx*ey-dy*ex)/Math.abs(dx*ez-dz*ex)<0.10);
    }
  } else assert.deepEqual(candidate.surface,control.surface);
  assert.deepEqual(candidate.sourceAdjacency,[3602,4290]);
  assert.equal(candidate.status,protectRamp ? 'blocked-west-approach-grade' : 'blocked-west-grade-and-ramp-overlap');
  const world = JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],
    {maxBuffer:32*1024*1024}));
  const get = id => world.authored_layout.objects.find(o => o.id === id);
  const westY = supportSampler(get(control.receiverId));
  const fixed = ['bi-i5-0-1','bi-i5-1-0','bi-i5-905-ramp-0','bi-sr905-0'].map(id =>
    ({id, faces:triangles(get(id)), changedArea:0, maxChange:0}));
  const [left,right,next] = control.surface[0];
  const across = [(right[0]-left[0])/3.5,(right[2]-left[2])/3.5];
  const along = [next[0]-left[0],next[2]-left[2]];
  const seams = [[],[]], prior = [];
  let changedArea = 0, largestGrade = 0;
  for (const face of candidate.retainedWest) {
    const points = plan(face), size = area(points);
    const [a,b,c] = face;
    const [dx,dy,dz] = b.map((v,i)=>v-a[i]), [ex,ey,ez] = c.map((v,i)=>v-a[i]);
    const det = dx*ez-dz*ex;
    assert.ok(det < 0,'upward winding');
    const gx = (dy*ez-dz*ey)/det, gz = (dx*ey-dy*ex)/det;
    largestGrade = Math.max(largestGrade,Math.hypot(gx,gz));
    if (face.some(([x,y,z])=>Math.abs(y-westY([x,z]))>1e-6)) changedArea+=size;
    // Each output face remains inside the original retained footprint.
    near(control.retainedWest.reduce((sum,f)=>sum+intersectionArea(points,plan(f)),0),size);
    for (const other of prior) near(intersectionArea(points,other),0);
    prior.push(points);

    const local = face.map(([x,y,z])=>[(x-left[0])*across[0]+(z-left[2])*across[1],
      (x-left[0])*along[0]+(z-left[2])*along[1], y]);
    for (const [side,s] of [0,3.5].entries()) {
      const edge = local.filter(([u,v])=>Math.abs(u-s)<1e-7 && v>=-1e-7 && v<=12+1e-7);
      if (edge.length !== 2) continue;
      const [p,q] = edge.sort((a,b)=>a[1]-b[1]);
      if (q[1]-p[1]<1e-7) continue;
      const row = Math.min(11,Math.floor((p[1]+q[1])/2));
      assert.ok(p[1]>=row-1e-7 && q[1]<=row+1+1e-7);
      const start = candidate.surface[2*row][side][1], end = candidate.surface[2*row+1][2-side][1];
      for (const [,v,y] of edge) near(y,start+(v-row)*(end-start));
      seams[side].push([p[1],q[1]]);
    }
    for (const support of fixed) for (const tri of support.faces) {
      const polygon = intersection(points,tri), shared = area(polygon);
      if (shared<1e-9) continue;
      const change = Math.max(...polygon.map(([x,z])=>Math.abs(a[1]+gx*(x-a[0])+gz*(z-a[2])-westY([x,z]))));
      if (change>1e-6) support.changedArea+=shared;
      support.maxChange=Math.max(support.maxChange,change);
    }
  }
  near(prior.reduce((s,p)=>s+area(p),0),control.retainedWest.reduce((s,f)=>s+area(plan(f)),0));
  for (const [side,segments] of seams.entries()) {
    segments.sort((a,b)=>a[0]-b[0]);
    const start=segments[0][0];
    near(start,[1.950028329,8.675469813][side]);
    let station=start;
    for (const [lo,hi] of segments) { near(station,lo); station=hi; }
    near(station,12);
  }
  near(largestGrade,protectRamp ? 0.214304864 : 0.247518368);
  near(changedArea,protectRamp ? 39.255593124 : 91.075813375);
  for (const support of fixed) {
    const ramp = !protectRamp && support.id === 'bi-i5-905-ramp-0';
    near(support.changedArea,ramp ? 50.186974582 : 0);
    near(support.maxChange,ramp ? 0.206009224 : 0);
  }
  // Bound any continuous replacement on the direct pavement chord while
  // preserving the strip and the original west height inside the ramp overlap.
  const [x0,,z0] = control.sideStep.xyz;
  const station = control.sideStep.stationM, row = Math.floor(station);
  const entryY = candidate.surface[2*row][0][1];
  const stripY = entryY+(station-row)*(candidate.surface[2*row][2][1]-entryY);
  const end = [1078.3399044402543,2080.0986840933147];
  assert.ok(Number.isFinite(supportSampler(get('bi-i5-905-ramp-0'))(end)));
  const dx = end[0]-x0, dz = end[1]-z0, length = Math.hypot(dx,dz);
  const ranges = [];
  for (const face of prior) {
    const clipped = intersection([[x0,z0],end],face);
    if (clipped.length<2) continue;
    const stations = clipped.map(([x,z])=>((x-x0)*dx+(z-z0)*dz)/length);
    ranges.push([Math.min(...stations),Math.max(...stations)]);
  }
  let covered = 0;
  for (const [lo,hi] of ranges.sort((a,b)=>a[0]-b[0])) {
    assert.ok(lo<=covered+1e-7,'uncovered chord to ramp overlap');
    covered=Math.max(covered,hi);
  }
  near(covered,length);
  const minimumGrade = (westY(end)-stripY)/length;
  near(minimumGrade,protectRamp ? 0.097957682 : 0.111785110);
  if (protectRamp) {
    // A single emitted triangle connects the fixed west edge on the entry
    // cross-section to the raised strip. No route interpolation is assumed.
    const entry = [1078.6669084711923,2085.529244794073];
    const at = (p,x,z) => Math.hypot(p[0]-x,p[2]-z)<1e-7;
    assert.ok(candidate.retainedWest.some(f=>f.some(p=>at(p,...entry)) && f.some(p=>at(p,x0,z0))));
    const fixedY = westY(entry);
    const freewayY = supportSampler(get('bi-i5-0-1'))(entry);
    near(fixedY-freewayY,0.645855427);
    for (const p of candidate.retainedWest.flat().filter(p=>at(p,...entry))) near(p[1],fixedY);
    const distance = Math.hypot(entry[0]-x0,entry[1]-z0);
    const highestStripY = left[1]+0.10*station;
    const lowerBound = (fixedY-highestStripY)/distance;
    assert.ok(lowerBound>0.20);
    t.diagnostic(JSON.stringify({westEntryY:fixedY, freewayY, highestStripY, distance, lowerBound}));
  }
  t.diagnostic(JSON.stringify({chordM:length, minimumGrade, seamStartM:seams.map(s=>s[0][0]),largestGrade,changedArea,
    fixed:fixed.map(({id,changedArea,maxChange})=>({id,changedArea,maxChange}))}));
});
