import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { cupSeat, pourState, pourTakes, reservePour, spoutTip } from "../previews/home-greetings/pour-motion.mjs";
import { pourRoom } from "../previews/home-greetings/pour-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+" differs from "+b);

test("Full scan includes each pour on both fitted actors",()=>{
  const jobs=suite(pourTakes);
  assert.deepEqual(jobs.map(j=>[j.id,j.partner]),[
    ["tea","Vesper"],["tea","Dorian"],["milk","Vesper"],["milk","Dorian"],
  ]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
});

for(const [id,take] of Object.entries(pourTakes)){
  const start=id==="tea"?0:.68;
  test(id+" only flows from the tilted spout into the open cup",()=>{
    let previous=start,frames=0;
    for(let i=0;i<=Math.ceil(60*take.duration);i++){
      const q=pourState(id,i/60);
      assert.ok(q.fill>=previous && q.fill<1);
      if(q.stream){
        frames++;
        assert.equal(q.grip,1);
        assert.equal(q.owner,"right");
        const [x,y,z]=q.jug,[u,v,w]=q.outlet,[a,b]=spoutTip;
        near(u,x+a*Math.cos(q.angle)-b*Math.sin(q.angle));
        near(v,y+a*Math.sin(q.angle)+b*Math.cos(q.angle));
        near(w,z);
        near(u,cupSeat[0]);
        near(w,cupSeat[2]);
        assert.ok(q.surface<v && v>cupSeat[1]+.092);
        assert.ok(q.fill>previous);
      }else if(q.fill!==previous)assert.equal(q.progress,1);
      previous=q.fill;
    }
    assert.ok(frames>(id==="tea"?90:35));
    near(previous,id==="tea" ? .68 : .84);
    assert.deepEqual(pourState(id,-1).jug,pourState(id,20).jug);
    assert.equal(pourState(id,0).fill,start);
  });

  test(id+" rejects a missing item, wrong fill and overlapping use. Stale release cannot cancel the next owner",()=>{
    const busy=new Map(),state={fill:start};
    for(const key of ["jug","cup","seat"])assert.equal(reservePour(id,"Dorian",busy,{...state,[key]:false}),null);
    assert.equal(reservePour(id,"Dorian",busy,{fill:1}),null);
    const first=reservePour(id,"Dorian",busy,state);
    assert.equal(reservePour(id,"Vesper",busy,state),null);
    first.release();
    const next=reservePour(id,"Vesper",busy,state);
    first.release();
    assert.equal(busy.get("tea").owner,"Vesper");
    next.release();
    assert.equal(busy.size,0);
  });

  for(const role of [0,1])test(id+" keeps the right grip fixed to the jug, feet planted and returns both hands for role "+role,()=>{
    const pose=t=>partnerPose(id,t,role);
    const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
    const initial=pose(0),end=pose(take.duration);
    for(const side of [true,false])assert.deepEqual(hand(initial,side),hand(end,side));
    const sign=role?-1:1;
    let held;
    for(let i=0;i<=Math.ceil(60*take.duration);i++){
      const t=i/60,q=pourState(id,t),p=pose(t),right=hand(p,true);
      assert.deepEqual(p.feet,initial.feet);
      assert.equal(hand(p,false).wrap,0);
      assert.ok(Object.values(expression(p)).every(x=>x>=0 && x<=1));
      if(q.lift>0)assert.equal(p.grip,1);
      if(p.grip!==1)continue;
      assert.equal(right.wrap,1);
      const [x,y,z]=right.palm;
      const local=[[x-p.gap-p.cup[0]*sign,y-p.cup[1],z-p.cup[2]*sign],right.along,right.normal]
        .flatMap(([a,b,c])=>[a*Math.cos(q.angle)-b*Math.sin(q.angle),a*Math.sin(q.angle)+b*Math.cos(q.angle),c]);
      held??=local;
      local.forEach((v,j)=>near(v,held[j]));
    }
    assert.ok(held);
  });
}

test("Interrupt at full flow clears the actual scene, preserves the next selection and supports rewind",()=>{
  const root=new Scene(),room=pourRoom(root,()=>{});
  const setting=root.children[0], [table,jug,cup,flow]=setting.children;
  const first=room.reserve("tea","Dorian");
  room.draw("tea",3.32);
  assert.ok(flow.visible);
  assert.equal(room.reserve("milk","Vesper"),null);
  first.release();
  assert.ok(!flow.visible && !setting.visible);
  const next=room.reserve("milk","Vesper");
  first.release();
  room.draw("milk",3.23);
  assert.ok(setting.visible && flow.visible);
  near(setting.rotation.y,0);
  room.draw("milk",0);
  assert.ok(!flow.visible);
  near(cup.children.at(-1).scale.y,.68);
  near(jug.rotation.z,0);
  next.release();
  for(const item of [table,jug,cup]){
    setting.remove(item);
    assert.equal(room.reserve("tea","Vesper"),null);
    setting.add(item);
  }
});
