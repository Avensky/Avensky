import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Group,Mesh,BoxGeometry,MeshBasicMaterial,Vector3} from "three";
import {portionKinds,portionTake,portionState,portionPlate,servingPlate} from "../previews/home-greetings/portion-motion.mjs";
import {portionRoom} from "../previews/home-greetings/portion-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {setPlacesRoom} from "../previews/home-greetings/set-places-room.mjs";
import {setPlacesTake} from "../previews/home-greetings/set-places-motion.mjs";
import {dinnerCallRoom} from "../previews/home-greetings/dinner-call-room.mjs";
import {dinnerCallTake} from "../previews/home-greetings/dinner-call-motion.mjs";
import {reservePour} from "../previews/home-greetings/pour-motion.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+" vs "+b);
function setup(){
  const scene=new Scene(),claims=new Map();
  const cafeTable=group=>{const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);};
  return {scene,claims,room:portionRoom(scene,cafeTable,claims),cafeTable};
}
test("Scan covers both fitted heroes and each portion type without changing other take IDs",()=>{
  const jobs=suite({portion:portionTake()});
  assert.deepEqual(jobs.map(({take,partner})=>[take.kind,partner]),[
    ["roll","Dorian"],["roll","Vesper"],["fruit","Dorian"],["fruit","Vesper"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
  assert.throws(()=>portionTake("unknown"),RangeError);
  assert.equal(reservePour("portion","Dorian",new Map(),{jug:true,cup:true,seat:true}),null);
});
for(const kind of portionKinds){
  test(kind+" is supported before pickup and after landing; exactly one owner at 60 Hz",()=>{
    const take=portionTake(kind),begin=portionState(0,take),end=portionState(take.duration,take);
    near(begin.center[1]-begin.halfHeight,servingPlate[1]);near(end.center[1]-end.halfHeight,portionPlate[1]);
    assert.ok(Math.hypot(begin.center[0]-servingPlate[0],begin.center[2]-servingPlate[2])+begin.radius<.112);
    assert.ok(Math.hypot(end.center[0]-portionPlate[0],end.center[2]-portionPlate[2])+end.radius<.106);
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const q=portionState(i/60,take);
      if(q.owner==="serving dish")assert.deepEqual(q.center,begin.center);
      if(q.owner==="personal plate")assert.deepEqual(q.center,end.center);
      if(q.owner==="right"){assert.equal(q.grip,1);assert.ok(q.center[1]>=portionPlate[1]+q.halfHeight);}
    }
    assert.deepEqual(portionState(-1,take),begin);assert.deepEqual(portionState(50,take),end);
  });
  for(const role of [0,1])test(kind+" keeps hand fixed to portion, left free, planted feet and smooth lap return for "+role,()=>{
    const take=portionTake(kind),pose=t=>partnerPose("portion",t,role,false,take);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    const initial=pose(0);
    for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
    let grip,previous;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=i/60,p=pose(t),q=p.portion,r=hand(t,true);
      assert.deepEqual(initial.feet,p.feet);assert.equal(p.sit,1);
      assert.ok(Math.abs(hand(t,false).palm[2])>=.15-1e-8);assert.equal(hand(t,false).wrap,0);
      if(previous)assert.ok(Math.hypot(...r.palm.map((v,j)=>v-previous.palm[j]))<.03);
      previous=r;
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      if(q.owner==="right"){
        assert.equal(r.wrap,1);
        const relative=[r.palm[0]-p.gap+q.center[0],r.palm[1]-q.center[1],r.palm[2]+q.center[2]];
        grip??=relative;relative.forEach((v,j)=>near(v,grip[j]));
      }
    }
  });
}
test("Replay and reverse seek move the same visible mesh, not a copy; the second portion stays put",()=>{
  const {room,scene}=setup(),take=portionTake("roll"),ticket=room.reserve(take,"Dorian"),root=scene.children[0];
  assert.ok(ticket);
  const food=root.getObjectByName("selected portion"),other=root.getObjectByName("remaining portion"),at=other.position.clone();
  assert.equal(food.children.filter(m=>m.visible).length,1);
  for(const time of [0,1.65,3.4,6.8,2.27,0,6.8]){
    assert.ok(ticket.draw(time));
    assert.deepEqual(food.position.toArray(),portionState(time,take).center);
    assert.equal(food.userData.owner,portionState(time,take).owner);
    assert.equal(root.children.filter(o=>o.name==="selected portion").length,1);
    assert.deepEqual(other.position,at);
  }
  ticket.release();assert.equal(root.visible,false);
});
test("Missing or busy fixture, occupied seat, occupied plate, unavailable serving and blocked reach prevent selection",()=>{
  for(const conditions of [{available:false},{occupiedSeat:true},{rightBusy:true},{leftBusy:true},{actorAvailable:false},{plateOccupied:true},{emptyServing:true},{obstacles:[{x:.16,z:-.16,radius:.06}]}]){
    const {room,claims}=setup();assert.equal(room.reserve(portionTake(),"Dorian",conditions),null);assert.equal(claims.size,0);
  }
  const {room,scene}=setup();
  scene.children[0].getObjectByName("personal plate").removeFromParent();
  assert.equal(room.reserve(portionTake(),"Dorian"),null);
});
test("Local clients contend for the same table; late interruption returns the portion and releases only its own claims",()=>{
  const {scene,room,claims,cafeTable}=setup(),other=portionRoom(scene,cafeTable,claims),cond={rightBusy:false};
  const take=portionTake("fruit"),first=room.reserve(take,"Vesper",cond);
  assert.ok(first.draw(2.8));assert.equal(other.reserve(take,"Dorian"),null);
  const settings=setPlacesRoom(scene,claims),dinner=dinnerCallRoom(scene,claims);
  assert.equal(settings.reserve(setPlacesTake(),"Dorian"),null);assert.equal(dinner.offer(dinnerCallTake()),null);
  cond.rightBusy=true;claims.set("table","unrelated");assert.equal(first.draw(3.5),false);
  assert.deepEqual([...claims],[["table","unrelated"]]);claims.delete("table");
  const next=other.reserve(take,"Dorian");assert.ok(next);first.release();assert.ok(next.draw(4.24));next.release();assert.equal(claims.size,0);
  assert.equal(first.draw(0),false);
});
test("A moved dish or lost prop during contact interrupts rather than duplicating food",()=>{
  const {scene,room,claims}=setup(),take=portionTake(),ticket=room.reserve(take,"Vesper");
  const root=scene.children[0],dish=root.getObjectByName("serving dish");
  assert.ok(ticket.draw(2.5));dish.position.x+=.02;
  assert.equal(ticket.draw(3),false);assert.equal(claims.size,0);assert.equal(root.visible,false);
  assert.equal(room.reserve(take,"Vesper"),null);
});

test("A late disappearance or disconnect during lift clears the session and cannot release a later claim",()=>{
  const {room,scene,claims}=setup(),state={actorAvailable:true};
  const take=portionTake("fruit"),ticket=room.reserve(take,"Dorian",state);
  assert.ok(ticket.draw(2.4));state.actorAvailable=false;
  assert.equal(ticket.draw(2.5),false);assert.equal(claims.size,0);
  state.actorAvailable=true;const next=room.reserve(take,"Dorian",state);
  assert.ok(next.draw(3));ticket.release();assert.ok(next.draw(3.3));
  const root=scene.children[0];root.getObjectByName("fruit").visible=false;
  assert.equal(next.draw(3.4),false);assert.equal(claims.size,0);
});
