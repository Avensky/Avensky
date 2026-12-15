import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road = '5bdd97614b92e7cd05e0be4a6d80a62f4b17dcc8';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const git = (...args) => execFileSync('git',args,{maxBuffer:32*1024*1024});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const det = (a,b,p) => (b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);

function heightSampler(object) {
  assert.equal(object.yaw,0);
  assert.equal(object.terrain.columns,2);
  assert.ok(object.solid && object.terrain.surface === 'firm');
  const points = object.terrain.points.map(p => p.map((v,i) => object.position[i]+v*object.size[i]));
  const triangles = [];
  for (let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d] = points.slice(i,i+4);
    triangles.push([a,c,b],[b,c,d]);
  }
  return point => {
    const hits = [];
    for (const [a,b,c] of triangles) {
      const area = det(a,b,c);
      assert.ok(Math.abs(area)>1e-12);
      const u = det(point,b,c)/area, v = det(a,point,c)/area, w = 1-u-v;
      if (Math.min(u,v,w)>=-1e-8) hits.push(u*a[1]+v*b[1]+w*c[1]);
    }
    assert.ok(hits.length && Math.max(...hits)-Math.min(...hits)<1e-6,'ambiguous or missing support');
    return hits[0];
  };
}

test('terminal partition fits ramp vertices and reproduces the west receiver height residual', t => {
  const dir = mkdtempSync(join(tmpdir(),'terminal-height-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',road,'frontend/scripts',
    'frontend/tests/fixtures/i5-sr905-road-release.json','frontend/src/worldBuilder/document')});
  const study = JSON.parse(execFileSync(process.execPath,[join(dir,'frontend/scripts/i5-sr905-terminal-partition.mjs'),world]));
  const collision = git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(hash(collision),'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(study.collisionSha256,hash(collision));
  assert.equal(study.revision,world);
  assert.equal(study.fixtureId,'south-bay-i5-sr905-terminal-partition-v1');
  assert.deepEqual(study.sourceAdjacency,[3602,4290]);
  const nav = git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(hash(nav),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes} = JSON.parse(nav);
  assert.equal(lanes[3602].road,'bi-i5-0-1');
  assert.ok(lanes[3602].next.includes(4290));
  assert.equal(lanes[4290].road,'bi-i5-905-ramp-0');
  const objects = JSON.parse(collision).authored_layout.objects;
  for (const id of ['bi-i5-905-ramp-0','bi-sr905-west-0']) {
    const sample = heightSampler(objects.find(o=>o.id===id));
    let worst, count=0;
    for (const [faceIndex,face] of study.faces.entries()) {
      if (face.owner!==id) continue;
      for (const xyz of face.vertices) {
        const deltaM = xyz[1]-sample(xyz);
        if (!worst || Math.abs(deltaM)>Math.abs(worst.deltaM)) worst={faceIndex,xyz,deltaM};
        count++;
      }
    }
    if (id==='bi-sr905-west-0') {
      assert.equal(count,105);
      assert.ok(Math.abs(worst.deltaM+0.062926151)<1e-6);
      assert.ok(Math.hypot(worst.xyz[0]-1082.097808,worst.xyz[2]-2078.161055)<1e-6);
    } else {
      assert.equal(count,234);
      assert.ok(Math.abs(worst.deltaM)<1e-6);
    }
    t.diagnostic(JSON.stringify({id,count,worst}));
  }
});
