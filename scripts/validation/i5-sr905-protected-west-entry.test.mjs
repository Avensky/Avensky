import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const road = '7d852298aa31a602306d8678bca4a293001820ce';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const entry = [1078.6669084711923, 2085.529244794073];
const seam = [1080.6343219700807, 2084.548556155402];
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024 });
const distance = ([x,,z], [px,pz]) => Math.hypot(x-px,z-pz);
const close = (actual, expected) => assert.ok(Math.abs(actual-expected) < 1e-6,
  'expected ' + expected + ', measured ' + actual);

function pavementFaces(object) {
  assert.equal(object.solid, true);
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  const vertices = object.terrain.points.map(p => p.map((v,i) => object.position[i]+v*object.size[i]));
  const faces = [];
  for (let i=0; i+3<vertices.length; i+=2) {
    const [a,b,c,d] = vertices.slice(i,i+4);
    faces.push([a,c,b],[b,c,d]);
  }
  return faces;
}

function heightAt(faces, [x,z]) {
  const hits = [];
  for (const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] of faces) {
    const area = (bx-ax)*(cz-az)-(bz-az)*(cx-ax);
    assert.ok(Math.abs(area)>1e-12);
    const u = ((x-ax)*(cz-az)-(z-az)*(cx-ax))/area;
    const v = ((bx-ax)*(z-az)-(bz-az)*(x-ax))/area;
    if (Math.min(u,v,1-u-v)>=-1e-9) hits.push(ay+u*(by-ay)+v*(cy-ay));
  }
  assert.ok(hits.length, 'missing projected pavement at ' + [x,z]);
  for (const y of hits) close(y,hits[0]);
  return hits[0];
}

test('protected west entry spans two source heights and exceeds the trial edge grade', t => {
  const dir = mkdtempSync(join(tmpdir(),'west-entry-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const archive = git('archive',road,'frontend/scripts/i5-sr905-*.mjs',
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json');
  execFileSync('tar',['-xf','-','-C',dir],{input:archive});
  const generator = join(dir,'frontend/scripts/i5-sr905-west-side-transition.mjs');
  const fixture = JSON.parse(execFileSync(process.execPath,[generator,world,'--protect-ramp']));
  assert.equal(fixture.fixtureId,'south-bay-i5-sr905-ramp-protected-west-v1');
  assert.equal(fixture.worldId,'binational_practice');
  assert.equal(fixture.revision,world);
  assert.deepEqual(fixture.sourceAdjacency,[3602,4290]);
  const collision = git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  const digest = createHash('sha256').update(collision).digest('hex');
  assert.equal(digest,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(fixture.collisionSha256,digest);
  assert.equal(fixture.navigationSha256,'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const objects = JSON.parse(collision).authored_layout.objects;
  const support = id => pavementFaces(objects.find(object => object.id === id));
  const westY = heightAt(support('bi-sr905-west-0'),entry);
  const freewayY = heightAt(support('bi-i5-0-1'),entry);
  close(westY,5.247025);
  close(freewayY,4.601170);

  // Both probes must be vertices of the same retained face. An arbitrary
  // chord between two patches would not establish a grade on this surface.
  const edgeFace = fixture.retainedWest.find(face => [entry,seam].every(probe =>
    face.some(vertex => distance(vertex,probe)<1e-7)));
  assert.ok(edgeFace,'missing entry-to-strip edge');
  close(heightAt([edgeFace],entry),westY);
  const seamY = heightAt(fixture.surface,seam);
  close(heightAt([edgeFace],seam),seamY);
  const cap = fixture.surface[0][0];
  const edgeM = Math.hypot(entry[0]-seam[0],entry[1]-seam[1]);
  // Check the cap-to-seam run follows two contiguous straight strip edges.
  const middle = fixture.surface[0][2];
  const end = fixture.surface[2][2];
  assert.deepEqual(middle,fixture.surface[2][0]);
  const plan = ([x,,z]) => [x,z];
  close(distance(middle,seam)+distance(end,seam),distance(middle,plan(end)));
  const stripRun = distance(cap,plan(middle))+distance(middle,seam);
  close(stripRun,distance(cap,seam));
  const maxSeamY = cap[1] + 0.10*stripRun;
  const minEdgeGrade = (westY-maxSeamY)/edgeM;
  const actualEdgeGrade = (westY-seamY)/edgeM;
  close(edgeM,2.198287);
  close(maxSeamY,4.797772);
  assert.ok(minEdgeGrade > 0.2043 && minEdgeGrade < 0.2044);
  close(actualEdgeGrade,0.208800367);
  assert.ok(actualEdgeGrade >= minEdgeGrade);
  t.diagnostic(JSON.stringify({westY,freewayY,sourceHeightDifferenceM:westY-freewayY,
    edgeM,seamY,maxSeamY,minEdgeGrade,actualEdgeGrade}));
});
