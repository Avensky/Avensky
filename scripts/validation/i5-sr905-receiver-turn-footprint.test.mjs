import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road='3bb2fb4789452eb46d45928f660e6d719c80bcc5';
const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const digest=data=>createHash('sha256').update(data).digest('hex');
const git=(...args)=>execFileSync('git',args,{maxBuffer:64*1024*1024});
const minus=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const length=v=>Math.hypot(...v);
const unit=v=>v.map(x=>x/length(v));
const midpoint=([a,b])=>a.map((v,i)=>(v+b[i])/2);

function materializeTurn(t) {
  const input=mkdtempSync(join(tmpdir(),'i5-receiver-turn-'));
  t.after(()=>rmSync(input,{recursive:true,force:true}));
  const files=['frontend/scripts','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json'];
  execFileSync('tar',['-xf','-','-C',input],{input:git('archive',road,'--',...files)});
  return JSON.parse(execFileSync(process.execPath,
    [join(input,'frontend/scripts/i5-sr905-receiver-turn.mjs'),world],
    {maxBuffer:64*1024*1024}));
}

function circleThrough(a,b,c) {
  const [ax,ay]=a,[bx,by]=b,[cx,cy]=c;
  const d=2*(ax*(by-cy)+bx*(cy-ay)+cx*(ay-by));
  assert.ok(Math.abs(d)>1e-9,'centerline witnesses must not be collinear');
  const aa=ax*ax+ay*ay,bb=bx*bx+by*by,cc=cx*cx+cy*cy;
  return [
    (aa*(by-cy)+bb*(cy-ay)+cc*(ay-by))/d,
    (aa*(cx-bx)+bb*(ax-cx)+cc*(bx-ax))/d,
  ];
}

function tangent(center,point,toward) {
  const radius=minus(point,center);
  const options=[unit([-radius[1],radius[0]]),unit([radius[1],-radius[0]])];
  return options.sort((a,b)=>dot(b,toward)-dot(a,toward))[0];
}

test('pinned receiver-turn rows form one directed full-width circular strip',t=>{
  const turn=materializeTurn(t);
  assert.equal(digest(JSON.stringify(turn)),'bda9ca9b0e92a2e3d684d60a745b50c7ccfd8a60a6f091ddc8d3242b2d62efaf');
  assert.deepEqual([turn.fixtureId,turn.revision,turn.sourceAdjacency,turn.supportIds,turn.rows.length],
    ['south-bay-i5-sr905-receiver-turn-v1',world,[3602,4290],
      ['bi-sr905-west-0','bi-i5-905-ramp-0'],33]);
  const centers=turn.rows.map(midpoint);
  const center=circleThrough(centers[0],centers[16],centers[32]);
  const radii=centers.map(p=>length(minus(p,center)));
  const widths=turn.rows.map(([a,b])=>length(minus(a,b)));
  const radiusM=radii.reduce((a,b)=>a+b,0)/radii.length;
  const widthM=widths.reduce((a,b)=>a+b,0)/widths.length;
  const radialErrorM=Math.max(...radii.map(r=>Math.abs(r-radiusM)));
  const widthErrorM=Math.max(...widths.map(w=>Math.abs(w-widthM)));

  const navBytes=git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(digest(navBytes),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes}=JSON.parse(navBytes),[from,to]=turn.sourceAdjacency.map(i=>lanes[i]);
  assert.ok(from.next.includes(turn.sourceAdjacency[1]));
  const direction=lane=>unit([lane.end.x-lane.start.x,lane.end.z-lane.start.z]);
  const startTangent=tangent(center,centers[0],minus(centers[1],centers[0]));
  const endTangent=tangent(center,centers.at(-1),minus(centers.at(-1),centers.at(-2)));
  const startAlignment=dot(startTangent,direction(from));
  const endAlignment=dot(endTangent,direction(to));
  t.diagnostic(JSON.stringify({road,world,radiusM,widthM,radialErrorM,widthErrorM,
    startAlignment,endAlignment}));
  assert.ok(radialErrorM<1e-9);
  assert.ok(widthErrorM<1e-9);
  assert.ok(Math.abs(radiusM-5.091160528)<1e-9);
  assert.ok(Math.abs(widthM-3.65)<1e-9);
  assert.ok(startAlignment>0.999999999);
  assert.ok(endAlignment>0.999999999);
});

test('pinned heavy-truck wheel centers exceed the optimistic turn footprint',t=>{
  const turn=materializeTurn(t);
  const centers=turn.rows.map(midpoint);
  const circle=circleThrough(centers[0],centers[16],centers[32]);
  const radiusM=length(minus(centers[0],circle));
  const laneWidthM=turn.rows.reduce((sum,[a,b])=>sum+length(minus(a,b)),0)/turn.rows.length;
  const vehicleBytes=git('show',world+':avenlab-server/src/assets/staging-test-vehicles.json');
  const vehicles=JSON.parse(vehicleBytes);
  const truck=vehicles.find(({id})=>id==='stage-heavy-truck-01');
  assert.ok(truck);
  const wheelbaseM=truck.frontAxle-truck.rearAxle;
  const halfWidth=laneWidthM/2;
  // Most favorable concentric placement: the inner rear wheel center is
  // exactly on the inside boundary. Tire width and body overhang are omitted.
  const rearAxleCenterRadius=radiusM-halfWidth+truck.rearTrack/2;
  const outerFrontRadiusM=Math.hypot(rearAxleCenterRadius+truck.frontTrack/2,wheelbaseM);
  const availableRadiusM=radiusM+halfWidth;
  const overshootM=outerFrontRadiusM-availableRadiusM;
  const trackSum=(truck.frontTrack+truck.rearTrack)/2;
  const radialRoom=laneWidthM-trackSum;
  const minimumCenterRadiusM=(wheelbaseM**2/radialRoom-trackSum)/2;
  const outerFrontAt=radius=>Math.hypot(radius-halfWidth+truck.rearTrack/2+truck.frontTrack/2,wheelbaseM);
  t.diagnostic(JSON.stringify({road,world,vehicleId:truck.id,wheelbaseM,laneWidthM,radiusM,
    availableRadiusM,outerFrontRadiusM,overshootM,minimumCenterRadiusM}));
  assert.ok(radialRoom>0);
  assert.ok(Math.abs(wheelbaseM-7.0653)<1e-9);
  assert.ok(Math.abs(overshootM-1.876371524)<1e-9);
  assert.ok(Math.abs(minimumCenterRadiusM-13.85002878)<1e-8);
  assert.ok(radiusM<minimumCenterRadiusM);
  assert.ok(Math.abs(outerFrontAt(minimumCenterRadiusM)-(minimumCenterRadiusM+halfWidth))<1e-9);
  assert.ok(outerFrontAt(minimumCenterRadiusM+0.1)<minimumCenterRadiusM+0.1+halfWidth);
});
