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
    assert.ok(Math.abs(Math.hypot(...b.berth[1].map((v,i)=>v-b.berth[0][i]))-18)<1e-8);
    assert.ok(Math.abs(b.bench[1]-b.point[1])>Math.abs(b.pole[1]-b.point[1]));
  }
  list.find(s=>s.id==="ib-9th").lanes.backward=0;
  assert.deepEqual(curbPlans(list).filter(s=>!s.active).map(s=>s.route),[933]);
});

test("each MTS direction reserves distinct solids outside the walk and boarding pad",()=>{
  const list=shoreSegments(), stops=curbPlans(list);
  const solids=stops.flatMap(b=>b.solids);
  assert.equal(new Set(solids.map(s=>s.id)).size,33);
  for(const b of stops){
    assert.ok(b.clear && b.walk.depth>=1.5);
    assert.deepEqual(b.solids.map(s=>s.center),[b.pole,b.bench,b.lamp]);
    for(const s of b.solids){
      for(const zone of [b.walk,b.boarding]){
        const dx=s.center[0]-zone.center[0], dz=s.center[1]-zone.center[1];
        const along=dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw);
        const back=dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw);
        assert.ok(Math.abs(along)>(zone.width+s.width)/2 ||
          Math.abs(back)>(zone.depth+s.depth)/2,s.id);
      }
      for(const other of solids)if(other!==s){
        assert.ok(Math.hypot(s.center[0]-other.center[0],s.center[1]-other.center[1])>
          (Math.hypot(s.width,s.depth)+Math.hypot(other.width,other.depth))/2,s.id);
      }
    }
  }
  const block=list.find(s=>s.id===stops[0].block), [x,z]=block.points.at(-1);
  block.points=[[x+32,z],[x,z]];
  assert.ok(curbPlans(list).filter(s=>s.block===block.id).every(s=>!s.active && !s.clear));
});
