import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const road = 'e0818e0c888633b177e2d4f42ef139a0f1122039';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git', args, {maxBuffer:64 * 1024 * 1024});
const hash = data => createHash('sha256').update(data).digest('hex');

// Evaluate the actual triangle under the query. Extrapolating its plane outside
// the pavement would manufacture support at an out-of-bounds starting station.
function pavementY(object, x, z) {
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  const pts = object.terrain.points.map(p => p.map((v,i) => object.position[i] + v*object.size[i]));
  for (let i=0; i+3<pts.length; i+=2) {
    for (const [a,b,c] of [[pts[i],pts[i+2],pts[i+1]], [pts[i+1],pts[i+2],pts[i+3]]]) {
      const dx=b[0]-a[0], dz=b[2]-a[2], ex=c[0]-a[0], ez=c[2]-a[2];
      const det=dx*ez-ex*dz;
      if (Math.abs(det)<1e-12) continue;
      const u=((x-a[0])*ez-(z-a[2])*ex)/det;
      const v=(dx*(z-a[2])-dz*(x-a[0]))/det;
      if (Math.min(u,v,1-u-v)>=-1e-8) return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
    }
  }
  return null;
}

test('measure absolute longitudinal grade at the published transition limiting station', t => {
  const dir = mkdtempSync(join(tmpdir(),'i5-transition-grade-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const files = ['transition-envelope','receiver-fit','profiled-navigation','support-footprint']
    .map(name=>'frontend/scripts/i5-sr905-'+name+'.mjs');
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',road,'--',...files,
    'frontend/src/worldBuilder/document','frontend/tests/fixtures/i5-sr905-road-release.json')});
  const run = file => JSON.parse(execFileSync(process.execPath,[join(dir,file),world]));
  const envelope = run(files[0]), fit = run(files[1]);
  const load = (path,sha) => {
    const bytes=git('show',world+':avenlab-server/src/assets/'+path);
    assert.equal(hash(bytes),sha);
    return JSON.parse(bytes);
  };
  const objects=load('blocks/binational_practice_colliders.json','afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9').authored_layout.objects;
  const lanes=load('navigation/binational_practice.json','361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f').lanes;
  assert.equal(hash(JSON.stringify(fit.replacements)),envelope.collisionOverlaySha256);
  assert.equal(envelope.collisionOverlaySha256,'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa');
  assert.deepEqual(envelope.movement,[3600,4290]);
  const lane=lanes[3600], dx=lane.end.x-lane.start.x, dz=lane.end.z-lane.start.z, len=Math.hypot(dx,dz);
  const freeway=objects.find(o=>o.id===lane.road);
  assert.equal(freeway.id,'bi-i5-0-1');
  assert.ok(lane.next.includes(4290));
  const west=envelope.surfaces.find(s=>s.id==='bi-sr905-west-0');
  const receiver=fit.replacements.find(o=>o.id===west.id) ?? objects.find(o=>o.id===west.id);
  const [x,z]=west.limiting.plan;
  const runM=(x-envelope.startPlan.x)*dx/len+(z-envelope.startPlan.z)*dz/len;
  assert.ok(runM>0);
  const start=[x-runM*dx/len,z-runM*dz/len];
  const startY=pavementY(freeway,...start), endY=pavementY(receiver,x,z), freewayEndY=pavementY(freeway,x,z);
  t.diagnostic(JSON.stringify({road,world,start,end:[x,z],runM,startY,endY,freewayEndY}));
  assert.ok([startY,endY,freewayEndY].every(Number.isFinite),'pavement must support each sampled endpoint');
  const absolutePct=100*(endY-startY)/runM;
  const relativePct=100*(endY-freewayEndY)/runM;
  t.diagnostic(JSON.stringify({absolutePct,relativePct}));
  assert.ok(Math.abs(relativePct-envelope.gradeLimitPct)<1e-6);
  assert.ok(Math.abs(runM-5.382129)<1e-6);
  assert.ok(Math.abs(absolutePct-11.842377)<1e-6);
  assert.ok(absolutePct<=envelope.gradeLimitPct);
});
