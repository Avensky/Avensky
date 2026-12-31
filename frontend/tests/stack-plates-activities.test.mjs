import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3,Box3} from "three";
import {clearTableTake,stackPlatesTake,clearTableState,clearTableTop,dirtyPlateRadius,collectionTray,plateStackPitch} from "../previews/home-greetings/clear-table-motion.mjs";
import {clearTableRoom} from "../previews/home-greetings/clear-table-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const setup=()=>{const scene=new Scene(),claims=new Map(),room=clearTableRoom(scene,claims);return {scene,claims,room};};
test("Stack plates is a distinct audited take, with both heroes and collection sides",()=>{
  assert.throws(()=>stackPlatesTake(0),RangeError);
  const jobs=suite({clearTable:clearTableTake(),stackPlates:stackPlatesTake()});
  assert.equal(jobs.length,8);
  assert.deepEqual(jobs.filter(j=>j.id==="stackPlates").map(j=>[j.partner,j.take.side]),[["Dorian",1],["Vesper",1],["Dorian",-1],["Vesper",-1]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())for(const side of [-1,1]){
  test(hero+" adds exactly one plate to the "+side+" stack, keeping both supporting plates fixed",()=>{
    const {scene,claims,room}=setup(),take=stackPlatesTake(side),ticket=room.reserve(take,hero);
    assert.ok(ticket);const root=scene.children[0],plate=root.getObjectByName("used plate"),lower=[1,2].map(i=>root.getObjectByName("stack plate "+i));
    const sign=role?-1:1,owners=[],positions=lower.map(o=>o.position.clone());
    assert.ok(lower.every(o=>o.userData.owner==="collection tray"));
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=Math.min(take.duration,i/60),q=clearTableState(t,take),p=partnerPose("stackPlates",t,role,false,take);
      assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
      const pos=plate.getWorldPosition(new Vector3());near(pos.x,sign*q.plate.x);near(pos.y,q.plate.y);near(pos.z,sign*q.plate.z);
      assert.equal(plate.userData.owner,q.owner);assert.equal(q.count,3);assert.equal(q.stackCount,t<4.59?2:3);
      assert.ok(lower.every((o,j)=>o.position.equals(positions[j])));
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(x=>x>=0&&x<=1));
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      const floor=clearTableTop+collectionTray.base+2*plateStackPitch;
      // Once the ceramic envelopes overlap, the held plate must be above
      // the full stack. Align before lowering; both hands hold until support.
      if(Math.abs(q.plate.z-side*.17)<2*dirtyPlateRadius)
        assert.ok(q.plate.y>=floor-1e-7,`stack collision at ${t}`);
      if(q.owner==="both hands"){assert.equal(q.left.grip,1);assert.equal(q.right.grip,1);}
      for(const right of [true,false]){
        const h=handTarget(p,right,role?1.36:1.46,.58,.05);
        if(q[right?"right":"left"].grip===1){near(h.palm[0],q.plate.x-.057);near(h.palm[1],q.plate.y+.089+(role?.018:0));near(h.palm[2],q.plate.z+(right?1:-1)*(.140+(role?.004:0)));}
      }
      assert.ok(new Box3().setFromObject(plate,true).min.y>=clearTableTop-1e-7);
    }
    assert.deepEqual(owners,["place","both hands","plate stack"]);
    near(plate.position.y,clearTableTop+collectionTray.base+2*plateStackPitch);
    for(const right of [true,false]){
      const h=t=>handTarget(partnerPose("stackPlates",t,role,false,take),right,role?1.36:1.46,.58,.05);
      assert.deepEqual(h(0),h(take.duration));
    }
    const end=plate.position.clone();assert.ok(ticket.draw(0));assert.ok(ticket.draw(take.duration));assert.ok(plate.position.equals(end));
    ticket.release();assert.equal(claims.size,0);assert.equal(root.visible,false);
    near(plate.position.z,-side*.17);
  });
}
test("Missing or unstable stack, full tray, loose scraps, busy hands and blocked approach deny atomically",()=>{
  for(const c of [{stackMissing:true},{stackUnstable:true},{stackHasLooseFood:true},{stackCount:1},{stackCount:3},{trayOccupied:true},{plateHasLooseFood:true},{leftBusy:true},{rightBusy:true},{obstacles:[{x:.1,z:.1,radius:.13}]}]){
    const {room,claims}=setup();assert.equal(room.reserve(stackPlatesTake(),"Dorian",c),null);assert.equal(claims.size,0);
  }
});
test("Stack cancellation at lift, alignment, seating and release resets without deleting the lower dishes",()=>{
  for(const t of [1.9,3.6,4.59,5.05]){
    const {room,claims,scene}=setup(),conditions={stackCount:2},a=room.reserve(stackPlatesTake(),"Vesper",conditions);
    assert.ok(a.draw(t));conditions.stackUnstable=true;
    assert.equal(a.draw(t+.01),false);assert.equal(claims.size,0);
    const root=scene.children[0];assert.equal(root.visible,false);
    assert.equal(root.getObjectByName("stack plate 1").parent.name,"collection tray");
    const b=room.reserve(stackPlatesTake(),"Dorian");assert.ok(b);a.release();assert.ok(b.draw(4.59));b.release();assert.equal(claims.size,0);
  }
});
test("Stack and clear actions contend for the same table, and tampered lower plates cannot be stolen",()=>{
  const {room,scene,claims}=setup(),other=clearTableRoom(scene,claims),a=room.reserve(stackPlatesTake(),"Dorian");
  assert.equal(other.reserve(clearTableTake(),"Vesper"),null);
  claims.set("stack plate 1","another actor");
  assert.equal(a.draw(3),false);assert.deepEqual([...claims],[["stack plate 1","another actor"]]);
  claims.clear();const b=room.reserve(stackPlatesTake(),"Vesper");assert.ok(b.draw(3));
  scene.children[0].getObjectByName("stack plate 2").position.z+=.02;
  assert.equal(b.draw(3.1),false);assert.equal(claims.size,0);
});
