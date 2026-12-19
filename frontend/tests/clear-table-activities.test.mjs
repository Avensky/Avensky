import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3,Box3} from "three";
import {clearTableTake,clearTableState,clearTableTop,dirtyPlateRadius,collectionTray} from "../previews/home-greetings/clear-table-motion.mjs";
import {clearTableRoom} from "../previews/home-greetings/clear-table-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const setup=()=>{const scene=new Scene(),claims=new Map(),room=clearTableRoom(scene,claims);return {scene,claims,room};};
test("Clear table registers both fitted heroes and both collection sides",()=>{
  assert.throws(()=>clearTableTake(0),RangeError);
  const jobs=suite({clearTable:clearTableTake()});assert.equal(jobs.length,4);
  assert.deepEqual(jobs.map(j=>[j.partner,j.take.side]),[["Dorian",1],["Vesper",1],["Dorian",-1],["Vesper",-1]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())for(const side of [-1,1]){
  test(hero+" clears one dirty plate to "+side+" with both grips and planted feet",()=>{
    const {scene,claims,room}=setup(),take=clearTableTake(side),ticket=room.reserve(take,hero);
    assert.ok(ticket);const root=scene.children[0],plate=root.getObjectByName("used plate"),tray=root.getObjectByName("collection tray");
    const sign=role?-1:1,owners=[];
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=Math.min(take.duration,i/60),q=clearTableState(t,take),p=partnerPose("clearTable",t,role,false,take);
      assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
      const pos=plate.getWorldPosition(new Vector3());near(pos.x,sign*q.plate.x);near(pos.y,q.plate.y);near(pos.z,sign*q.plate.z);
      assert.equal(plate.userData.owner,q.owner);assert.equal(q.count,1);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(x=>x>=0&&x<=1));
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="both hands"){assert.equal(q.left.grip,1);assert.equal(q.right.grip,1);}
      for(const right of [true,false]){
        const key=handTarget(p,right,role?1.36:1.46,.58,.05),grip=q[right?"right":"left"].grip;
        if(grip===1){near(key.palm[0],q.plate.x-.057);near(key.palm[1],q.plate.y+.086+(role?.012:0));near(key.palm[2],q.plate.z+(right?1:-1)*(.140+(role?.004:0)));}
      }
      // Contact with the tray floor occurs only at the end. The ceramic
      // clears each lip when their horizontal envelopes overlap.
      const dist=Math.abs(q.plate.z-side*.17);
      if(dist<collectionTray.depth/2+dirtyPlateRadius&&dist>collectionTray.depth/2-dirtyPlateRadius-.006)
        assert.ok(q.plate.y>=clearTableTop+collectionTray.lip-1e-6,`lip at ${t}`);
      assert.ok(new Box3().setFromObject(plate,true).min.y>=clearTableTop-1e-7);
    }
    assert.deepEqual(owners,["place","both hands","collection tray"]);
    for(const right of [true,false]){
      const hand=t=>handTarget(partnerPose("clearTable",t,role,false,take),right,role?1.36:1.46,.58,.05);
      assert.deepEqual(hand(0),hand(take.duration));
    }
    near(plate.position.z,tray.position.z);near(plate.position.y,clearTableTop+collectionTray.base);
    const end=plate.position.clone();assert.ok(ticket.draw(0));assert.ok(ticket.draw(take.duration));assert.ok(plate.position.equals(end));
    ticket.release();assert.equal(claims.size,0);assert.equal(root.visible,false);near(plate.position.z,-side*.17);
  });
}
test("Missing, busy, occupied, loose food and blocked approach deny without partial claims",()=>{
  for(const c of [{available:false},{actorAvailable:false},{leftBusy:true},{rightBusy:true},{plateMissing:true},{trayMissing:true},{trayOccupied:true},{seatOccupied:true},{plateHasLooseFood:true},{obstacles:[{x:.1,z:.1,radius:.13}]}]){
    const {room,claims}=setup();assert.equal(room.reserve(clearTableTake(),"Dorian",c),null);assert.equal(claims.size,0);
  }
});
test("Interruptions during grip, carry or release deterministically clear claims and reset preview",()=>{
  for(const t of [1.35,3.1,4.96]){
    const {room,claims,scene}=setup(),conditions={actorAvailable:true};
    const first=room.reserve(clearTableTake(),"Dorian",conditions);assert.ok(first.draw(t));
    conditions.actorAvailable=false;assert.equal(first.draw(t+.01),false);assert.equal(claims.size,0);
    assert.equal(scene.children[0].visible,false);
    const next=room.reserve(clearTableTake(),"Vesper");assert.ok(next);
    first.release();assert.ok(next.draw(4.59));next.release();assert.equal(claims.size,0);
  }
});
test("Overlapping local actors and externally mutated anchors cannot steal a claim",()=>{
  const {room,claims,scene}=setup(),other=clearTableRoom(scene,claims);
  const a=room.reserve(clearTableTake(),"Dorian");assert.equal(other.reserve(clearTableTake(-1),"Vesper"),null);
  claims.set("used plate","external");assert.equal(a.draw(3.2),false);assert.deepEqual([...claims],[["used plate","external"]]);
  claims.clear();
  for(const [name,mutate] of [["ceramic",o=>o.removeFromParent()],["tray floor",o=>o.position.y+=.02],["top",o=>o.visible=false],["used plate",o=>o.position.x+=.03],["clear table 1",o=>o.rotation.x=.1]]){
    const {room,claims,scene}=setup(),ticket=room.reserve(clearTableTake(),"Vesper");assert.ok(ticket.draw(2.5));
    mutate(scene.children[0].getObjectByName(name));assert.equal(ticket.draw(2.51),false);assert.equal(claims.size,0);
  }
});
