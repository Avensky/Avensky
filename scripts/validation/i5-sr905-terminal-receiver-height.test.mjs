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

// Intersect the direct freeway-to-west chord with each candidate face.
function chordSection(vertices, start, end) {
  const [a,b,c] = vertices;
  const determinant = det(a,b,c);
  assert.ok(Math.abs(determinant)>1e-12);
  let lo=0, hi=1;
  for (const [i,p] of vertices.entries()) {
    const q=vertices[(i+1)%3];
    const from=det(p,q,start)/determinant, to=det(p,q,end)/determinant;
    if (from<0 && to<0) return;
    if (from<0) lo=Math.max(lo,from/(from-to));
    if (to<0) hi=Math.min(hi,from/(from-to));
  }
  if (hi-lo<=1e-9) return;
  function height(t) {
    const point=start.map((v,i)=>v+(end[i]-v)*t);
    return (det(point,b,c)*a[1]+det(a,point,c)*b[1]+det(a,b,point)*c[1])/determinant;
  }
  return {lo,hi,entryY:height(lo),exitY:height(hi)};
}

function verifyWestChord(study, objects, t) {
  const start=[1082.116680460356,0,2088.036782609007];
  const end=[1081.4030963137677,0,2084.1653483218774];
  const sample=id=>heightSampler(objects.find(o=>o.id===id));
  const startY=sample('bi-i5-0-1')(start), westY=sample('bi-sr905-west-0')(end);
  const length=Math.hypot(end[0]-start[0],end[2]-start[2]);
  const sections=study.faces.map(f=>chordSection(f.vertices,start,end))
    .filter(Boolean).sort((a,b)=>a.lo-b.lo);
  let station=0, y=startY;
  for (const s of sections) {
    assert.ok(Math.abs(s.lo-station)<1e-8, 'gap or overlap along the test chord');
    assert.ok(Math.abs(s.entryY-y)<1e-6,'vertical seam at a face crossing');
    assert.ok(Math.abs(s.exitY-s.entryY)<=0.1*length*(s.hi-s.lo)+1e-7);
    station=s.hi;
    y=s.exitY;
  }
  assert.ok(Math.abs(station-1)<1e-8);
  const lowerBound=westY-startY-.1*length;
  assert.ok(Math.abs(lowerBound-.317723908)<1e-6);
  assert.ok(westY-y>=lowerBound-1e-7 && westY-y<lowerBound+.00005);
  t.diagnostic(JSON.stringify({facesCrossed:sections.length,length,startY,westY,endY:y,lowerBound}));
}

for (const fixture of [
  {name:'terminal partition', revision:road, id:'south-bay-i5-sr905-terminal-partition-v1', flags:[],
    westDelta:-0.062926151, westXZ:[1082.097808,2078.161055]},
  {name:'fitted approach', revision:'c2c6df5ac373722b85111b522109bfd6c09b43a3',
    id:'south-bay-i5-sr905-terminal-approach-fit-v1', flags:['--fit-approach'],
    westDelta:-0.496738343, westXZ:[1081.403096,2084.165348]},
  {name:'bounded west tie', revision:'988e029ac2eb5c000d1ffcda3f97be3c3f3fc7a0',
    id:'south-bay-i5-sr905-west-tie-v1', script:'i5-sr905-west-tie.mjs', flags:[],
    westDelta:-0.317762911},
]) test(fixture.name + ' fits ramp vertices and measures the west receiver residual', t => {
  const dir = mkdtempSync(join(tmpdir(),'terminal-height-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',dir],{input:git('archive',fixture.revision,'frontend/scripts',
    'frontend/tests/fixtures/i5-sr905-road-release.json','frontend/src/worldBuilder/document')});
  const study = JSON.parse(execFileSync(process.execPath,[join(dir,'frontend/scripts',fixture.script ?? 'i5-sr905-terminal-partition.mjs'),world,...fixture.flags]));
  const collision = git('show',world+':avenlab-server/src/assets/blocks/binational_practice_colliders.json');
  assert.equal(hash(collision),'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  assert.equal(study.collisionSha256,hash(collision));
  assert.equal(study.revision,world);
  assert.equal(study.fixtureId,fixture.id);
  assert.deepEqual(study.sourceAdjacency,[3602,4290]);
  const nav = git('show',world+':avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(hash(nav),'361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {lanes} = JSON.parse(nav);
  assert.equal(lanes[3602].road,'bi-i5-0-1');
  assert.ok(lanes[3602].next.includes(4290));
  assert.equal(lanes[4290].road,'bi-i5-905-ramp-0');
  const objects = JSON.parse(collision).authored_layout.objects;
  if (fixture.script) verifyWestChord(study,objects,t);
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
    t.diagnostic(JSON.stringify({id,count,worst}));
    if (id==='bi-sr905-west-0') {
      assert.equal(count,105);
      assert.ok(Math.abs(worst.deltaM-fixture.westDelta)<1e-6);
      if (fixture.westXZ) assert.ok(Math.hypot(worst.xyz[0]-fixture.westXZ[0],worst.xyz[2]-fixture.westXZ[1])<1e-6);
      const priorWitness = study.faces.filter(face => face.owner === id)
        .flatMap(face => face.vertices)
        .find(([x,,z]) => Math.hypot(x-1082.097808,z-2078.161055)<1e-6);
      assert.ok(priorWitness);
      assert.ok(Math.abs(priorWitness[1]-sample(priorWitness)+0.062926151)<1e-6);
    } else {
      assert.equal(count,234);
      assert.ok(Math.abs(worst.deltaM)<1e-6);
    }
  }
});
