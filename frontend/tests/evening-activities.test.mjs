import assert from "node:assert/strict";
import test from "node:test";
import { handTarget, partnerPose } from "../previews/home-greetings/motion.mjs";
import { bedTrack, chairTrack, lateTakes, reserveEnd, rowCount, seatZ } from "../previews/home-greetings/late-motion.mjs";

const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const hand=(p,right)=>handTarget(p,right,1.31,.594,.048);

for(const places of [2,4,6]) {
  test("End seats, cancellation and stale releases at a table for "+places,()=>{
    const occupied=new Set([0]);
    const near=reserveEnd(places,occupied,new Set());
    assert.equal(near.index,1);
    const far=reserveEnd(places,occupied,new Set([0,1]));
    if(places===2)assert.equal(far,null);
    else {
      assert.equal(far.index,places-1);
      assert.ok(far.release());
    }
    assert.ok(near.release());
    const next=reserveEnd(places,occupied,new Set());
    assert.equal(next.index,1);
    assert.equal(near.release(),false);
    assert.ok(occupied.has(next.index));
    assert.equal(reserveEnd(places,new Set(Array.from({length:places},(_,i)=>i)),new Set()),null);
  });

  for(const entry of [-1,1])test("Chair and foot contacts at "+places+" places, end "+entry,()=>{
    const take={...lateTakes.supper,places,entry};
    const pose=t=>partnerPose("supper",t,1,true,take);
    assert.deepEqual(chairTrack(0,entry),chairTrack(15,entry));
    let last=pose(0);
    for(let i=1;i<=900;i++){
      const t=i/60, p=pose(t);
      const h=hand(p,entry===1);
      if(p.grip===1){
        assert.ok(Math.abs(p.gap-h.palm[0]-p.chair-.199)<1e-7);
        assert.ok(Math.abs(-p.offset-h.palm[2]-entry*(seatZ(places,0)+.178))<1e-7);
      }
      if(p.sit===1) assert.ok(Math.abs(p.gap-p.chair)<.01);
      assert.ok(Math.min(...p.feet.map(x=>x[1]))<1e-7);
      assert.ok(dist(hand(last,entry===1).wrist,h.wrist)<.037);
      for(let row=1;row<rowCount(places);row++){
        const other=partnerPose("supper",t,1,true,{...take,row});
        assert.ok(Math.abs(other.offset-p.offset)>.89);
        assert.equal(other.sit,1);
      }
      last=p;
    }
  });
}

for(const side of [-1,1]){
  test("One phone returns to the same nightstand, side "+side,()=>{
    const state=t=>bedTrack("bedside",t,1,side);
    assert.deepEqual(state(0).phone.phone.center,state(11).phone.phone.center);
    assert.equal(state(11).phone.pick,0);
    assert.equal(state(5.9).phone.lift,1);
    assert.equal(hand(state(5.9),side>0).extend,1);
    const edge=bedTrack("sleep",0,1,side);
    for(const right of [true,false])assert.deepEqual(hand(state(11),right).palm,hand(edge,right).palm);
    assert.equal(state(11).x,edge.x);
    assert.equal(state(11).yaw,edge.yaw);
  });

  test("Feet clear the frame, partner stays asleep and hands follow the covers, side "+side,()=>{
    for(let i=0;i<=1080;i++) {
      const p=bedTrack("sleep",i/60,1,side),partner=bedTrack("sleep",i/60,0,side);
      assert.ok((p.x-partner.x)*side>.88);
      assert.equal(partner.face.blink,1);
      if(p.turnIn>.125)assert.equal(p.lift,1);
      if(p.clutch===1)for(const right of [true,false]){
        const h=hand(p,right);
        assert.ok(Math.abs(p.z+h.palm[0]-(.277-.69*p.cover))<1e-6);
      }
    }
    const end=bedTrack("sleep",18,1,side);
    assert.equal(end.sit,0);
    assert.equal(end.clutch,0);
    assert.equal(end.cover,0);
  });
}

test("Rewinding either rig gives identical targets through all three clips",()=>{
  for(const [id,take] of Object.entries(lateTakes))for(const role of [0,1]){
    const pose=t=>partnerPose(id,t,role,true,take);
    let prev=pose(0);
    for(let i=1;i<=60*take.duration;i++){
      const p=pose(i/60);
      for(const right of [false,true]){
        const h=hand(p,right);
        assert.ok(dist(h.wrist,hand(prev,right).wrist)<.036);
        assert.ok(Math.abs(dist(h.wrist,h.palm)-.048)<1e-7);
      }
      prev=p;
    }
    assert.deepEqual(pose(take.duration),prev);
    assert.deepEqual(pose(1.5),partnerPose(id,1.5,role,true,take));
  }
});
