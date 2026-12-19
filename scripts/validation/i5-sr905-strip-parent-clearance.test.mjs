import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const road = 'a38fbf32674fb18137478be1d11e0496706411d9';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer:64*1024*1024});
const plan = ([x,,z]) => [x,z];
const turn = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);

// Clip in X/Z. On a convex overlap the difference between the two height
// planes is affine and reaches its extrema at polygon vertices.
function overlap(first, second) {
  let polygon = first.map(plan);
  const corners = second.map(plan);
  const orientation = Math.sign(turn(...corners));
  assert.notEqual(orientation, 0);
  for (let i=0; i<3; i++) {
    const a=corners[i], b=corners[(i+1)%3], next=[];
    for (let j=0; j<polygon.length; j++) {
      const p=polygon[j], q=polygon[(j+1)%polygon.length];
      const dp=orientation*turn(a,b,p), dq=orientation*turn(a,b,q);
      if (dp >= 0) next.push(p);
      if ((dp < 0) !== (dq < 0)) {
        const t=dp/(dp-dq);
        next.push(p.map((v,k)=>v+t*(q[k]-v)));
      }
    }
    polygon=next;
  }
  return polygon;
}

function height(face, point) {
  const [a,b,c]=face.map(plan);
  const determinant=turn(a,b,c);
  assert.ok(Math.abs(determinant)>1e-12);
  return face[0][1]+(turn(a,point,c)*(face[1][1]-face[0][1])+
    turn(a,b,point)*(face[2][1]-face[0][1]))/determinant;
}

test('downstream inboard strip and parent overlap height envelope', t => {
  const temp=mkdtempSync(join(tmpdir(),'sr905-strip-parent-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  execFileSync('tar',['-xf','-','-C',temp],{input:git('archive',road,
    'frontend/scripts/i5-sr905-*.mjs','frontend/src/worldBuilder/document',
    'frontend/tests/fixtures/i5-sr905-road-release.json')});
  const read = script => JSON.parse(execFileSync(process.execPath,[join(temp,'frontend/scripts',script),world]));
  const upstream=read('i5-sr905-upstream-return.mjs'), parent=read('i5-sr905-protected-cut-blend.mjs');
  for(const receipt of [upstream,parent]) {
    assert.equal(receipt.revision,world);
    assert.equal(receipt.worldId,'binational_practice');
    assert.deepEqual(receipt.sourceAdjacency,[3602,4290]);
    assert.equal(receipt.collisionSha256,'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  }
  const strip=upstream.downstreamStrip.faces;
  assert.equal(digest(JSON.stringify(strip)),'ff889729ee89e9fb3970c460f95b70fbfc5f19bc28008021f5f4d2cff5802ce6');
  assert.equal(digest(JSON.stringify(parent.triangles)),'f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c');
  const vertices=[];
  let areaM2=0;
  for (const [stripIndex,s] of strip.entries()) for (const [parentIndex,p] of parent.triangles.entries()) {
    const polygon=overlap(s,p);
    let area=0;
    for(let i=1;i+1<polygon.length;i++) area+=Math.abs(turn(polygon[0],polygon[i],polygon[i+1]))/2;
    if(area<1e-10) continue;
    areaM2+=area;
    for(const xz of polygon) {
      const stripY=height(s,xz), parentY=height(p,xz);
      vertices.push({stripIndex,parentIndex,xz,stripY,parentY,deltaM:stripY-parentY});
    }
  }
  vertices.sort((a,b)=>a.deltaM-b.deltaM);
  const low=vertices[0], high=vertices.at(-1);
  t.diagnostic(JSON.stringify({areaM2,low,high}));
  assert.ok(Math.abs(areaM2-6.042604)<1e-6);
  assert.ok(Math.abs(low.deltaM)<1e-8);
  assert.ok(Math.abs(high.deltaM-0.369537180)<1e-8);
  if (process.env.SR905_REQUIRE_DISJOINT_PAVEMENT === '1') {
    assert.ok(areaM2<=1e-10, `two pavement owners over ${areaM2} m²; maximum height difference ${high.deltaM} m at ${high.xz}`);
  }
});

test('synthetic clipping control accepts either winding and separates disjoint decks', () => {
  const flat=[[0,0,0],[2,0,0],[0,0,2]];
  const lifted=flat.map(([x,,z])=>[x,2*x+z+1,z]);
  for (const face of [lifted,[...lifted].reverse()]) {
    const polygon=overlap(flat,face);
    assert.equal(Math.abs(turn(...polygon))/2,2);
    assert.deepEqual(polygon.map(point=>height(face,point)).sort((a,b)=>a-b),[1,3,5]);
    assert.deepEqual(overlap(flat,face.map(([x,y,z])=>[x+3,y,z])),[]);
  }
});
