import test from "node:test";
import assert from "node:assert/strict";
import { Box3,Scene,Vector3 } from "three";
import { setPlacesTake,setPlacesState,placePosition,tablePosition,settingTop,settingTray } from "../previews/home-greetings/set-places-motion.mjs";
import { setPlacesRoom } from "../previews/home-greetings/set-places-room.mjs";
import { partnerPose,handTarget,expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} differs from ${b}`);
const heroes=["Dorian","Vesper"];
function setup(){const scene=new Scene(),locks=new Map(),room=setPlacesRoom(scene,locks);return {scene,locks,room};}
test("Every seat size and both fitted heroes are scheduled in the audit",()=>{
  const jobs=suite({setPlaces:setPlacesTake()});
  assert.equal(jobs.length,24);
  for(const places of [2,4,6])for(let slot=0;slot<places;slot++)
    assert.deepEqual(jobs.filter(j=>j.take.places===places&&j.take.slot===slot).map(j=>j.partner),heroes);
  for(const [places,slot] of [[3,0],[2,-1],[4,4],[6,.2]])assert.throws(()=>setPlacesTake(places,slot),RangeError);
});
for(const [role,hero] of heroes.entries()){
  test(hero+" lifts the same complete setting, supports it, releases both hands and returns",()=>{
    const take=setPlacesTake(6,4),{room,scene,locks}=setup(),ticket=room.reserve(take,hero),root=scene.children[0];
    assert.ok(ticket);
    const tray=root.getObjectByName("setting 4"),owners=[],initial=tray.position.clone();
    assert.equal(tray.children.filter(m=>m.name==="plate").length,1);
    for(let i=0;i<=take.duration*60;i++){
      const t=i/60,q=setPlacesState(t),p=partnerPose("setPlaces",t,role,false,take);
      assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
      const at=tray.getWorldPosition(new Vector3()),sign=role?-1:1;
      near(at.x,q.tray.x*sign);near(at.y,q.tray.y);near(at.z,q.tray.z*sign);
      const bounds=new Box3().setFromObject(tray,true);
      assert.ok(bounds.min.y>=settingTop-1e-7);
      assert.equal(p.feet.flat().every(n=>n===0),true);
      assert.ok(Object.values(expression(p)).every(x=>x>=0&&x<=1));
      if(q.owner==="both hands"){
        assert.equal(q.left.grip,1);assert.equal(q.right.grip,1);
      }else near(q.tray.y,settingTop);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      for(const right of [true,false]){
        const qHand=q[right?"right":"left"],key=handTarget(p,right,role?1.36:1.46,.58,.05);
        if(qHand.grip===1){
          near(key.palm[0],q.tray.x-.069);
          near(key.palm[1],q.tray.y+settingTray.lip+.069+(role?.009:0));
          near(key.palm[2],q.tray.z+(right?1:-1)*.174);
        }
      }
    }
    assert.deepEqual(owners,["staging","both hands","place"]);
    for(const right of [true,false]){
      const hand=t=>handTarget(partnerPose("setPlaces",t,role,false,take),right,role?1.36:1.46,.58,.05);
      assert.deepEqual(hand(0),hand(take.duration));
    }
    near(tray.position.x,.52);near(tray.position.z,0);ticket.draw(3.2);const mid=tray.position.clone();
    ticket.draw(0);assert.ok(tray.position.equals(initial));ticket.draw(3.2);assert.ok(tray.position.equals(mid));
    ticket.release();assert.equal(locks.size,0);assert.equal(root.visible,false);assert.ok(tray.position.equals(initial));
  });
}
test("All 12 layouts contain only one separate tray and plate per place with clear tabletop and approach",()=>{
  for(const places of [2,4,6])for(let slot=0;slot<places;slot++){
    const take=setPlacesTake(places,slot),{room,scene}=setup(),ticket=room.reserve(take,"Dorian");
    const root=scene.children[0],table=tablePosition(take),tray=root.getObjectByName("setting "+slot);
    assert.equal(root.children.filter(o=>o.name.startsWith("setting ")).length,places);
    assert.equal(root.children.filter(o=>o.name.startsWith("setting ")&&o.visible).length,slot+1);
    for(let i=0;i<places;i++){
      const g=root.getObjectByName("setting "+i);
      assert.equal(g.children.filter(m=>m.name==="plate").length,1);
      assert.ok(g.getObjectByName("napkin")&&g.getObjectByName("fork handle")&&g.getObjectByName("knife handle"));
      if(i!==slot){
        const {x,z}=placePosition(take,i);
        near(g.position.x,x);near(g.position.z,z);
      }
    }
    const chair=root.getObjectByName("chair "+slot),bounds=new Box3().setFromObject(chair,true);
    assert.ok(bounds.max.x<-.30);
    for(let i=0;i<=take.duration*60;i+=3){
      ticket.draw(i/60);scene.updateMatrixWorld(true);
      const moved=new Box3().setFromObject(tray,true);
      assert.ok(moved.min.x>=table.x-table.halfWidth-1e-7&&moved.max.x<=table.x+table.halfWidth+1e-7);
      assert.ok(moved.min.z>=table.z-table.halfLength-1e-7&&moved.max.z<=table.z+table.halfLength+1e-7);
      for(let j=0;j<slot;j++)assert.equal(moved.intersectsBox(new Box3().setFromObject(root.getObjectByName("setting "+j),true)),false);
    }
    ticket.release();
  }
});
test("Busy or disconnected hands, occupied setting or blocked approach deny without a partial claim",()=>{
  const take=setPlacesTake(4,3);
  for(const conditions of [{leftBusy:true},{rightBusy:true},{available:false},{seatOccupied:true},{obstacles:[{x:-.02,z:.1,radius:.1}]}]){
    const {room,locks}=setup();assert.equal(room.reserve(take,"Vesper",conditions),null);assert.equal(locks.size,0);
  }
  for(const key of ["table","place:4/3","setting:4/3"]){
    const {room,locks}=setup();locks.set(key,"other");assert.equal(room.reserve(take,"Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
  }
});
test("Missing, moved or hidden fixture and late conflicting claim cancel without stealing another owner",()=>{
  const take=setPlacesTake(2,1);
  for(const [part,mutate] of [["plate",o=>o.removeFromParent()],["chair 1",o=>o.position.x+=.02],["dining table",o=>o.visible=false],["setting 1",o=>o.position.x+=.03]]){
    const {room,scene,locks}=setup(),first=room.reserve(take,"Dorian");
    first.draw(2.6);const root=scene.children[0];
    mutate(root.getObjectByName(part));assert.equal(first.draw(2.62),false);assert.equal(locks.size,0);
    assert.equal(root.visible,false);
  }
  const {room,locks}=setup(),first=room.reserve(take,"Dorian");
  locks.set("setting:2/1","another host");
  assert.equal(first.draw(3),false);assert.deepEqual([...locks],[["setting:2/1","another host"]]);
});
test("Local hosts cannot double reserve; interruption, rejoin and stale release are deterministic",()=>{
  const {room,locks,scene}=setup(),take=setPlacesTake(6,2),conditions={available:true};
  const other=setPlacesRoom(scene,locks),first=room.reserve(take,"Dorian",conditions);
  assert.equal(other.reserve(setPlacesTake(6,3),"Vesper"),null);
  assert.ok(first.draw(3.2));conditions.available=false;assert.equal(first.draw(3.21),false);assert.equal(locks.size,0);
  const next=other.reserve(setPlacesTake(6,3),"Vesper");assert.ok(next);first.release();
  assert.ok(next.draw(4.57));next.release();assert.equal(locks.size,0);
});
