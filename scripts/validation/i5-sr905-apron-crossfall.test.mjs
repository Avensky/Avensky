import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = '504f65bcb0922b7cafa017c567211f01bffcc0a5';
const digest = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git',args,{maxBuffer:64*1024*1024});
const cross = ([x,z],[u,v]) => x*v-z*u;
const minus = (a,b) => a.map((v,i)=>v-b[i]);
const plan = p => [p[0],p[2]];

// Resolve directional height change from two independent horizontal displacements
// on the triangle. Slopes are signed in the common lane-3600 reference frame.
function grade(a,b,c,axis) {
  const ab=minus(b,a), ac=minus(c,a);
  const det=cross(plan(ab),plan(ac));
  assert.ok(Math.abs(det)>1e-8);
  return 100*(ab[1]*cross(axis,plan(ac))+ac[1]*cross(plan(ab),axis))/det;
}

function readApron(t, revision, ...options) {
  const input=mkdtempSync(join(tmpdir(),'i5-apron-crossfall-'));
  t.after(()=>rmSync(input,{recursive:true,force:true}));
  const files=['transition-apron','transition-envelope','profiled-navigation','receiver-fit','support-footprint']
    .map(name=>'frontend/scripts/i5-sr905-'+name+'.mjs');
  execFileSync('tar',['-xf','-','-C',input],{input:git('archive',revision,'--',...files,
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json')});
  return JSON.parse(execFileSync(process.execPath,[join(input,files[0]),world,...options])).apron;
}

test('independent longitudinal and transverse grades across the physical apron diagonal', t => {
  const apron = readApron(t,road);
  assert.equal(digest(JSON.stringify(apron)),'376058c00e14686d178a3aa2999367928f7dd3c334e8db9da4809d1ba6b6c4bc');
  const nav=git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(digest(nav),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes}=JSON.parse(nav), {start,end,next}=lanes[3600];
  assert.ok(next.includes(4290));
  const delta=[end.x-start.x,end.z-start.z];
  const forward=delta.map(v=>v/Math.hypot(...delta)), left=[-forward[1],forward[0]];
  assert.deepEqual([apron.yaw,apron.terrain.columns,apron.terrain.points.length],[0,2,4]);
  const corners=apron.terrain.points.map(p=>p.map((v,i)=>apron.position[i]+v*apron.size[i]));
  const faces=[[0,2,1],[1,2,3]].map(indices=>{
    const vertices=indices.map(i=>corners[i]);
    return {longitudinal:grade(...vertices,forward),transverse:grade(...vertices,left)};
  });
  const crossfallChange=faces[1].transverse-faces[0].transverse;
  const diagonalStart=plan(corners[1]), diagonal=minus(plan(corners[2]),diagonalStart);
  const crossings=[];
  for (const [id,lane] of lanes.entries()) {
    if (lane.road!==lanes[3600].road) continue;
    const origin=[lane.start.x,lane.start.z], run=minus([lane.end.x,lane.end.z],origin);
    const offset=minus(diagonalStart,origin), det=cross(run,diagonal);
    if (Math.abs(det)<1e-10) continue;
    const along=cross(offset,diagonal)/det, across=cross(offset,run)/det;
    if (along>0 && along<1 && across>0 && across<1) crossings.push(id);
  }
  t.diagnostic(JSON.stringify({road,world,faces,crossfallChange,crossings}));
  assert.deepEqual(crossings,[3600,3601,3602,3603,3604,3605]);
  assert.ok(Math.abs(faces[0].longitudinal-11.842377)<1e-6);
  assert.ok(Math.abs(faces[1].longitudinal+0.789433)<1e-6);
  assert.ok(Math.abs(crossfallChange-2.251189)<1e-6);
});

test('outer shoulder separation from the directed I-5 exit approach', t => {
  const revision = 'd875f4120e3ff4b09f2ec7bcdcb266a190087437';
  const apron = readApron(t, revision, '--outer-shoulder');
  assert.equal(digest(JSON.stringify(apron)), '5926027d9088031c9c8ee9f4080c4f2d20fdf2b88c5ce29476ac3718702fb14c');
  const nav = git('show', world + ':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(digest(nav), '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes} = JSON.parse(nav);
  assert.ok(lanes[3600].next.includes(4290));
  assert.deepEqual([apron.yaw, apron.terrain.columns, apron.terrain.points.length], [0, 2, 4]);
  const vertices = apron.terrain.points.map(p => p.map((v,i) => apron.position[i] + v * apron.size[i]));
  // An affine projection attains its extrema at the triangle vertices.
  // A positive signed minimum separates the entire patch from the lane line.
  const margins = [];
  for (let index = 3600; index <= 3605; index++) {
    const {road:laneRoad,start,end} = lanes[index];
    assert.equal(laneRoad, lanes[3600].road);
    const run = [end.x-start.x,end.z-start.z];
    const signed = vertices.map(([x,,z]) => cross(run,[x-start.x,z-start.z])/Math.hypot(...run));
    const gap = Math.max(Math.min(...signed), -Math.max(...signed));
    assert.ok(gap > 0, 'shoulder overlaps the lateral range of lane ' + index);
    margins.push(gap);
  }
  const run = minus([lanes[3600].end.x,lanes[3600].end.z],[lanes[3600].start.x,lanes[3600].start.z]);
  const forward = run.map(v => v/Math.hypot(...run));
  const faces = [[0,2,1],[1,2,3]].map(indices => {
    const points = indices.map(i => vertices[i]);
    return [grade(...points,forward), grade(...points,[-forward[1],forward[0]])];
  });
  t.diagnostic(JSON.stringify({revision,world,laneCenterMarginsM:margins,faceGradesPct:faces}));
  const rounded = values => values.map(v => Number(v.toFixed(6)));
  assert.deepEqual(rounded(margins), [9.125,5.475,1.825,14.375,18.025,21.675]);
  assert.deepEqual(faces.map(rounded), [[11.842377,0.012151],[7.698062,6.670396]]);
});
