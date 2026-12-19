import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {biteKinds,biteTake,biteState,bitePlate,biteLips,biteMoment} from "../previews/home-greetings/bite-motion.mjs";
import {biteRoom} from "../previews/home-greetings/bite-room.mjs";
import {portionRoom} from "../previews/home-greetings/portion-room.mjs";
import {portionTake} from "../previews/home-greetings/portion-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {reservePour} from "../previews/home-greetings/pour-motion.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
function fixture(){
  const scene=new Scene(),claims=new Map(),cafeTable=group=>{
    const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);
  };
  return {scene,claims,cafeTable,room:biteRoom(scene,cafeTable,claims)};
}
test("Both fitted actors and both foods have separate strict-scan cases; the drink path cannot claim bite",()=>{
  const jobs=suite({bite:biteTake()});
  assert.deepEqual(jobs.map(({partner,take})=>[partner,take.kind]),[["Dorian","roll"],["Vesper","roll"],["Dorian","fruit"],["Vesper","fruit"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
  assert.throws(()=>biteTake("unknown"),RangeError);
  assert.equal(reservePour("bite","Dorian",new Map(),{jug:true,cup:true,seat:true}),null);
});
for(const kind of biteKinds)for(const role of [0,1]){
  test(kind+" · actor "+role+" uses one plate and one hand, reaches the lip, consumes only once",()=>{
    const take=biteTake(kind),start=biteState(0,role,take),end=biteState(take.duration,role,take);
    assert.deepEqual(start.center,end.center);near(start.center[1]-start.halfHeight,bitePlate[1]);
    assert.ok(Math.hypot(start.center[0]-bitePlate[0],start.center[2]-bitePlate[2])+start.radius<.106);
    const lip=biteLips[role],contact=biteState(3.5,role,take);
    near(contact.center[0]+contact.radius,lip[0]+.001);near(contact.center[1],lip[1]);near(contact.center[2],lip[2]);
    let previous,consumed=0;
    for(let i=0;i<=take.duration*60;i++){
      const q=biteState(i/60,role,take);
      if(q.owner==="personal plate")assert.deepEqual(q.center,start.center);
      else{assert.equal(q.owner,"right");assert.equal(q.grip,1);assert.ok(q.center[1]>=start.center[1]);}
      if(q.bitten&&!previous?.bitten){consumed++;assert.ok(q.t>=biteMoment);assert.equal(q.mouth,1);}
      if(previous?.bitten)assert.equal(q.bitten,true);
      previous=q;
    }
    assert.equal(consumed,1);
    assert.deepEqual(biteState(-1,role,take),start);assert.deepEqual(biteState(90,role,take),end);
  });
  test(kind+" · actor "+role+" rotates grasp without sliding, plants feet and returns both arms",()=>{
    const take=biteTake(kind),pose=t=>partnerPose("bite",t,role,false,take);
    const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
    const initial=pose(0);
    for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
    let gripDistance,previous;
    for(let i=0;i<=take.duration*60;i++){
      const t=i/60,p=pose(t),q=p.bite,r=hand(t,true),free=hand(t,false);
      assert.equal(p.sit,1);assert.deepEqual(p.feet,initial.feet);
      assert.equal(free.wrap,0);assert.ok(Math.abs(free.palm[2])>=.15-1e-8);
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      if(previous)assert.ok(Math.hypot(...r.palm.map((v,j)=>v-previous.palm[j]))<.03);
      previous=r;
      if(q.owner==="right"){
        const offset=[r.palm[0]-p.gap+q.center[0],r.palm[1]-q.center[1],r.palm[2]+q.center[2]];
        const radius=Math.hypot(...offset);gripDistance??=radius;near(radius,gripDistance);assert.equal(r.wrap,1);
      }
    }
    assert.notDeepEqual(hand(1.7,true).along,hand(3.5,true).along);
  });
}
test("Reverse seek keeps exactly one item with its bitten visual state; no food placed on the other dish",()=>{
  const {scene,room}=fixture(),take=biteTake("fruit"),ticket=room.reserve(take,"Vesper");
  const root=scene.children[0],food=root.getObjectByName("bite food"),other=root.getObjectByName("other place");
  const count=other.children.length;
  for(const t of [0,3.6,3.8,8,1.7,5.65,0,8]){
    assert.ok(ticket.draw(t));const q=biteState(t,1,take);
    assert.deepEqual(food.position.toArray(),q.center);assert.equal(food.userData.owner,q.owner);assert.equal(food.userData.bitten,q.bitten);
    assert.deepEqual(food.children.filter(m=>m.visible).map(m=>m.name),["fruit "+(q.bitten?"bitten":"whole")]);
    assert.equal(other.children.length,count);assert.equal(root.children.filter(m=>m.name==="bite food").length,1);
  }
  ticket.release();assert.equal(root.visible,false);
});
test("Missing, occupied or inaccessible plate and seat, busy hands and unavailable actor fail without a claim",()=>{
  for(const conditions of [{available:false},{occupiedSeat:true},{rightBusy:true},{leftBusy:true},{actorAvailable:false},{plateOccupied:true},{emptyPlate:true},{obstacles:[{x:.33,z:0,radius:.06}]}]){
    const {room,claims}=fixture();assert.equal(room.reserve(biteTake(),"Dorian",conditions),null);assert.equal(claims.size,0);
  }
  const {scene,room}=fixture();
  scene.children[0].getObjectByName("personal plate").removeFromParent();assert.equal(room.reserve(biteTake(),"Dorian"),null);
});
test("Competing local actor or portion action cannot use same table; interrupted bite releases just its own claim",()=>{
  const {scene,room,claims,cafeTable}=fixture(),other=biteRoom(scene,cafeTable,claims),portions=portionRoom(scene,cafeTable,claims);
  const take=biteTake(),state={actorAvailable:true},first=room.reserve(take,"Vesper",state);
  assert.ok(first.draw(3.8));assert.equal(other.reserve(take,"Dorian"),null);
  assert.equal(portions.reserve(portionTake(),"Dorian"),null);
  state.actorAvailable=false;claims.set("table","new owner");assert.equal(first.draw(4),false);
  assert.deepEqual([...claims],[["table","new owner"]]);claims.delete("table");
  const next=other.reserve(take,"Dorian");assert.ok(next);first.release();assert.ok(next.draw(3.8));next.release();
  assert.equal(claims.size,0);assert.equal(first.draw(0),false);
});
test("Late food disappearance and displaced plate interrupt and cannot retain a reservation",()=>{
  const {scene,room,claims}=fixture(),take=biteTake(),ticket=room.reserve(take,"Dorian");
  const root=scene.children[0];assert.ok(ticket.draw(2.6));
  root.getObjectByName("roll whole").visible=false;assert.equal(ticket.draw(3),false);assert.equal(claims.size,0);
  const next=room.reserve(take,"Dorian");assert.ok(next.draw(4));
  root.getObjectByName("personal plate").position.x+=.02;
  assert.equal(next.draw(4.3),false);assert.equal(claims.size,0);assert.equal(root.visible,false);
});

test("A displaced food mesh, moved child geometry or stale owner cannot be overwritten mid-bite",()=>{
  for(const change of [
    food=>food.position.x+=.03,
    food=>food.getObjectByName("roll bitten").scale.setScalar(2),
    food=>food.userData.owner="other actor"]){
    const {scene,room,claims}=fixture(),ticket=room.reserve(biteTake(),"Dorian");
    assert.ok(ticket.draw(3.8));change(scene.children[0].getObjectByName("bite food"));
    assert.equal(ticket.draw(4),false);assert.equal(claims.size,0);assert.equal(scene.children[0].visible,false);
  }
});
