import assert from "node:assert/strict";
import test from "node:test";
import { shoreSegments, curbPlans, elmCircle } from "../src/worldBuilder/roads/palmShore.ts";
import profile from "../src/worldBuilder/roads/ibEighthGround.json" with {type:"json"};

test("8th connects through Encina to Elm with continuous ground coverage",()=>{
  const list=shoreSegments(), get=id=>list.find(s=>s.id==="shore-"+id).points;
  assert.ok(list.filter(s=>s.id.startsWith("shore-")).every(s=>!s.shore));
  assert.equal(list.filter(s=>s.shore)[0].id,"ib-9th");
  const approach=get("eighth-elm"), line=[approach[0],...get("eighth")];
  assert.deepEqual(approach[1],line[1]);
  assert.ok(get("elmEast").includes(line[0]));
  const length=line.slice(1).reduce((n,[x,z],i)=>n+Math.hypot(x-line[i][0],z-line[i][1]),0);
  assert.ok(Math.abs(profile.at(-1)[0]-length)<.01);
  assert.equal(profile[0][0],0);
  for(const [i,[d,h]] of profile.entries()){
    assert.ok(Number.isFinite(h));
    if(i)assert.ok(d>profile[i-1][0] && d-profile[i-1][0]<=5.01);
  }
  const {center,ring,arms,island,lane}=elmCircle();
  assert.deepEqual(center,line[0]);
  assert.equal(arms.length,3);
  assert.deepEqual(ring[0],ring.at(-1));
  assert.ok(ring[1][1]<center[1]);
  for(const p of [...ring,...arms.flatMap(a=>[a.entry.at(-1),a.exit[0]])])
    assert.ok(Math.abs(Math.hypot(p[0]-center[0],p[1]-center[1])-island-lane/2)<1e-8);
});

test("Palm separates turn storage and MTS curb plans respect direction and clearance",()=>{
  const list=shoreSegments();
  const palm=list.filter(s=>s.street==="Palm Ave");
  assert.deepEqual(palm[0].lanes,{forward:1,backward:1,center:true});
  assert.deepEqual(palm.at(-1).lanes,{forward:2,backward:2,center:false});
  const stops=curbPlans(list);
  assert.equal(stops.length,11);
  for(const b of stops) {
    const block=list.find(s=>s.id===b.block);
    assert.ok(b.active && b.lamp[0]<block.points[0][0]);
    assert.equal(Math.sign(b.pole[1]-b.point[1]),b.route===933?1:-1);
    assert.equal(b.berth[1][0]-b.berth[0][0],18);
    assert.ok(Math.abs(b.bench[1]-b.point[1])>Math.abs(b.pole[1]-b.point[1]));
  }
  list.find(s=>s.id==="ib-9th").lanes.backward=0;
  assert.deepEqual(curbPlans(list).filter(s=>!s.active).map(s=>s.route),[933]);
});
