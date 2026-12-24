import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {edgeSplit} from './i5-sr905-edge-split.mjs';
import {earlyTaper} from './i5-sr905-early-taper.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {area, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

test('outside widening conserves taper area, excludes freeway faces and meets their edge heights', () => {
  const study = edgeSplit(revision);
  const parent = earlyTaper(revision, {fitSupport:true});
  const world = JSON.parse(execFileSync('git', ['show', revision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer:32*1024*1024}));
  const road = world.authored_layout.objects.find(o => o.id === 'bi-i5-0-1');
  const freeway = triangles(road), strip = triangles(parent.patch), height = supportSampler(road);
  assert.equal(study.retainedRoadId, road.id);
  assert.equal(study.parentPatchSha256, parent.patchSha256);
  assert.deepEqual(study.sourceAdjacency, [3602,4290]);
  const exterior = study.exterior.map(face => face.map(([x,,z]) => [x,z]));
  let seamVertices = 0;
  for (const [index, face] of exterior.entries()) {
    const size = area(face);
    assert.ok(size > 0);
    assert.ok(Math.abs(strip.reduce((sum,t) => sum + intersectionArea(face,t),0) - size) < 1e-7);
    assert.ok(freeway.every(t => intersectionArea(face,t) < 1e-8));
    assert.ok(exterior.slice(index+1).every(t => intersectionArea(face,t) < 1e-8));
    for (const [x,y,z] of study.exterior[index]) {
      const expected = height([x,z]);
      if (expected === undefined) continue;
      assert.ok(Math.abs(expected-y) < 1e-8);
      seamVertices++;
    }
  }
  assert.ok(seamVertices > 0);
  const original = strip.reduce((sum,t) => sum + area(t), 0);
  const retained = strip.reduce((sum,t) =>
    sum + freeway.reduce((n,f) => n + intersectionArea(t,f),0), 0);
  assert.ok(Math.abs(study.installedAreaM2 - retained) < 1e-7);
  assert.ok(Math.abs(exterior.reduce((sum,t) => sum + area(t),0) + retained - original) < 1e-7);
});

test('graded exterior keeps the plan and endpoint heights and bounds every face slope', () => {
  const before=edgeSplit(revision), after=edgeSplit(revision,{gradeTransition:true});
  assert.equal(after.fixtureId,'south-bay-i5-sr905-graded-edge-v1');
  assert.equal(after.status,'inactive-pending-terminal-transition');
  assert.deepEqual(after.sourceAdjacency,[3602,4290]);
  const plan=mesh=>mesh.map(face=>face.map(([x,,z])=>[x,z]));
  assert.deepEqual(plan(after.exterior),plan(before.exterior));
  const {patch}=earlyTaper(revision,{fitSupport:true});
  const terminal=patch.terrain.points.slice(-2).map(p=>p.map((v,i)=>patch.position[i]+v*patch.size[i]));
  const world=JSON.parse(execFileSync('git',['show',revision+
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024}));
  const freewayY=supportSampler(world.authored_layout.objects.find(o=>o.id===after.retainedRoadId));
  const vertices=after.exterior.flat();
  for (const [x,y,z] of vertices) {
    const installed=freewayY([x,z]);
    if (installed!==undefined) assert.ok(Math.abs(y-installed)<1e-8);
  }
  for (const end of terminal) assert.ok(vertices.some(p=>Math.hypot(...p.map((v,i)=>v-end[i]))<1e-8));

  const magnitude=([a,b,c])=>{
    const [dx,dy,dz]=b.map((v,i)=>v-a[i]), [ex,ey,ez]=c.map((v,i)=>v-a[i]);
    return Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)/Math.abs(dx*ez-ex*dz);
  };
  const rise=study=>study.exterior[8][1][1]-study.exterior[8][0][1];
  assert.ok(Math.abs(rise(before)-0.45217387)<1e-8);
  assert.ok(Math.abs(rise(after)-0.00051934)<1e-8);
  assert.ok(Math.abs(Math.max(...after.exterior.map(magnitude))-0.079935665)<1e-8);
  // A flatter exterior can still run below the installed receiver in the overlap.
  const witness=[1082.097808228584,2078.1610552790385], hits=[];
  for (const [a,b,c] of after.exterior) {
    const [dx,dy,dz]=b.map((v,i)=>v-a[i]), [ex,ey,ez]=c.map((v,i)=>v-a[i]);
    const x=witness[0]-a[0], z=witness[1]-a[2], det=dx*ez-ex*dz;
    const u=(x*ez-z*ex)/det, v=(dx*z-dz*x)/det;
    if (Math.min(u,v,1-u-v)>=-1e-8) hits.push(a[1]+u*dy+v*ey);
  }
  assert.ok(hits.length);
  const west=world.authored_layout.objects.find(o=>o.id==='bi-sr905-west-0');
  assert.ok(Math.abs(supportSampler(west)(witness)-Math.max(...hits)-0.422538)<1e-6);

});
