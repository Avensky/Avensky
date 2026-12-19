import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import test from 'node:test';

const revision = '426743255bf5d92aee11a289e466a6f7de2d6c39';
function read(path, sha) {
  const bytes = execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path], {maxBuffer:64*1024*1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
  return JSON.parse(bytes);
}

const cross = (a,b,p) => (b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
function faces(object) {
  assert.equal(object.solid, true);
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  const points = object.terrain.points.map(point => {
    const [x,y,z] = point.map((v,i) => object.position[i]+v*object.size[i]);
    return {x,y,z};
  });
  const triangles = [];
  for(let i=0;i+3<points.length;i+=2) {
    const [a,b,c,d] = points.slice(i,i+4);
    triangles.push([a,c,b],[b,c,d]);
  }
  return triangles;
}

// Barycentric coordinates vary linearly along the plan chord. Intersect their
// three nonnegative intervals to cover triangle interiors without fixed steps.
function clip(face, start, end) {
  const [a,b,c] = face;
  const area = cross(a,b,c);
  assert.ok(Math.abs(area)>1e-12);
  const weights = p => [cross(b,c,p)/area,cross(c,a,p)/area,cross(a,b,p)/area];
  const from = weights(start), to = weights(end);
  let lo=0, hi=1;
  for(let i=0;i<3;i++) {
    if(from[i]<0 && to[i]<0) return null;
    const slope=to[i]-from[i];
    if(from[i]<0) lo=Math.max(lo,-from[i]/slope);
    if(to[i]<0) hi=Math.min(hi,-from[i]/slope);
  }
  if(hi<=lo) return null;
  const y = t => face.reduce((sum,p,i)=>sum+p.y*(from[i]+t*(to[i]-from[i])),0);
  return {lo,hi,y};
}

function envelope(triangles,start,end) {
  const spans = triangles.map(face=>clip(face,start,end)).filter(Boolean);
  const breaks = new Set([0,1,...spans.flatMap(s=>[s.lo,s.hi])]);
  // The upper envelope can switch inside a triangle overlap.
  for(const [i,a] of spans.entries()) for(const b of spans.slice(i+1)) {
    const lo=Math.max(a.lo,b.lo), hi=Math.min(a.hi,b.hi);
    if(hi<=lo) continue;
    const d=a.y(lo)-b.y(lo), e=a.y(hi)-b.y(hi);
    if(d*e<0) breaks.add(lo+(hi-lo)*d/(d-e));
  }
  const cuts=[...breaks].sort((a,b)=>a-b);
  let maxErrorM=0, gapFraction=0;
  for(let i=1;i<cuts.length;i++) {
    const lo=cuts[i-1], hi=cuts[i], mid=(lo+hi)/2;
    const active=spans.filter(s=>s.lo<=mid && mid<=s.hi);
    if(!active.length) {gapFraction+=hi-lo; continue;}
    for(const t of [lo,hi]) {
      const top=Math.max(...active.map(s=>s.y(t)));
      maxErrorM=Math.max(maxErrorM,Math.abs(start.y+t*(end.y-start.y)-top));
    }
  }
  const lengthM=Math.hypot(end.x-start.x,end.z-start.z);
  return {lengthM,gapM:gapFraction*lengthM,maxErrorM};
}

test('synthetic chord detects an interior gap and an upper-envelope crossing',()=>{
  const patch=(lo,hi,y)=>[{x:lo,z:0,y:y(lo)},{x:hi,z:0,y:y(hi)},{x:lo,z:1,y:y(lo)}];
  const a={x:0,z:0,y:1}, b={x:2,z:0,y:1};
  const gap=envelope([patch(0,.75,()=>1),patch(1,2,()=>1)],a,b);
  assert.ok(Math.abs(gap.gapM-.25)<1e-12);
  const crossing=envelope([patch(0,2,x=>1-x),patch(0,2,x=>x-1).reverse()],a,b);
  assert.deepEqual(crossing,{lengthM:2,gapM:0,maxErrorM:1});
});

test('three directed I-5 lane-end chords into SR-905 ramp 4290',t=>{
  const map=read('blocks/binational_practice_colliders.json','c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c');
  const nav=read('navigation/binational_practice.json','b618a42c1f3d8bfde092cbb523826377ad1aa0f0de4410962f7c87b801bd1530');
  assert.equal(map.map_id,'binational_practice');
  assert.equal(nav.map_id,map.map_id);
  const objects=map.authored_layout.objects;
  const ids=['bi-i5-0-1','bi-i5-1-0','bi-sr905-west-0','bi-sr905-0','bi-i5-905-ramp-0'];
  const triangles=ids.flatMap(id=>faces(objects.find(o=>o.id===id)));
  const ramp=nav.lanes[4290];
  assert.equal(ramp.road,ids[4]);
  for(const index of [3600,3601,3602]) {
    const lane=nav.lanes[index];
    assert.equal(lane.road,ids[0]);
    assert.ok(lane.next.includes(4290));
    assert.equal(lane.to,ramp.from);
    const result=envelope(triangles,lane.end,ramp.start);
    t.diagnostic(JSON.stringify({revision,index,...result}));
    assert.ok(result.gapM<1e-7,'uncovered chord at lane '+index);
    assert.ok(result.lengthM>1, "expected distinct lane endpoints");
    assert.ok(result.maxErrorM<1e-6,"GPS and pavement height diverge at lane "+index);
  }
});
