import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {passDishTake,passDishState,dishRadius,dishStart,dishHeroes} from "../previews/home-greetings/pass-dish-motion.mjs";
import {passDishRoom} from "../previews/home-greetings/pass-dish-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {portionRoom} from "../previews/home-greetings/portion-room.mjs";
import {portionTake} from "../previews/home-greetings/portion-motion.mjs";
import {setPlacesRoom} from "../previews/home-greetings/set-places-room.mjs";
import {setPlacesTake} from "../previews/home-greetings/set-places-motion.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);
function setup(){
  const scene=new Scene(),claims=new Map(),cafeTable=group=>{const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);};
  return {scene,claims,cafeTable,room:passDishRoom(scene,cafeTable,claims)};
}
test("Dish pass has four independent audit cases and stable motion ID",()=>{
  const jobs=suite({dishPass:passDishTake()});
  assert.deepEqual(jobs.map(({id,take})=>[id,take.sender,take.reply]),[
    ["dishPass",0,"accept"],["dishPass",0,"decline"],["dishPass",1,"accept"],["dishPass",1,"decline"]]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,4);
  assert.throws(()=>passDishTake(2),RangeError);assert.throws(()=>passDishTake(0,"later"),RangeError);
});
for(const sender of [0,1])for(const reply of ["accept","decline"]){
 const take=passDishTake(sender,reply),accept=reply==="accept",side=sender?1:-1;
 test("Supported slide "+sender+" "+reply+" has one owner throughout and no duplicate",()=>{
  let previous=passDishState(0,take),changes=0;
  for(let i=0;i<=Math.ceil(take.duration*60);i++){
   const q=passDishState(i/60,take);
   assert.ok(Math.abs(q.x)+dishRadius<.368);assert.equal(q.z,0);
   assert.ok(Math.abs(q.x-previous.x)<.009);
   assert.ok(side*q.x<=side*previous.x+1e-9);
   assert.ok(q.grips.every(g=>g>=0&&g<=1));
   if(previous.owner!==q.owner){changes++;assert.deepEqual(q.grips,[1,1]);near(q.x,0);}
   if(!accept){assert.deepEqual(q.grips,[0,0]);near(q.x,side*dishStart);}
   previous=q;
  }
  assert.equal(changes,accept?1:0);near(previous.x,side*dishStart*(accept?-1:1));
  assert.deepEqual(previous.grips,[0,0]);
 });
 test("Planted feet, hand contacts and returns "+sender+" "+reply,()=>{
  for(const role of [0,1]){
   const pose=t=>partnerPose("dishPass",t,role,false,take);
   const hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
   const initial=pose(0);assert.deepEqual(initial.feet,[[-.13,0,0],[-.13,0,0]]);for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
   let grip,previous;
   for(let i=0;i<=Math.ceil(take.duration*60);i++){
    const t=i/60,p=pose(t),q=p.passDish,r=hand(t,true);
    assert.equal(p.sit,1);assert.deepEqual(p.feet,initial.feet);
    assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    if(previous)assert.ok(Math.hypot(...r.palm.map((v,j)=>v-previous.palm[j]))<.045);
    previous=r;
    if(p.grip===1){
      const relative=[r.palm[0]-p.gap-q.x*(role?-1:1),r.palm[1],r.palm[2]];
      grip??=relative;relative.forEach((v,j)=>near(v,grip[j]));
    }
   }
  }
 });
 test("One dish and its food persist on reverse seek "+sender+" "+reply,()=>{
  const {room,scene,claims}=setup(),invite=room.offer(take);
  assert.ok(invite);assert.equal(invite[reply](dishHeroes[sender]),null);
  const ticket=invite[reply](dishHeroes[1-sender]),root=scene.children[0],dish=root.getObjectByName("shared serving dish");
  const children=[...dish.children];
  assert.ok(ticket);assert.equal(claims.has("table"),accept);
  for(const t of [0,4.45,4.66,take.duration,2.5,0,take.duration]){
   assert.equal(ticket.draw(t),true);const q=passDishState(t,take);
   near(dish.position.x,q.x);assert.equal(dish.position.y,0);assert.equal(dish.userData.owner,dishHeroes[q.owner]);assert.deepEqual(dish.children,children);
   for(const side of [-1,1]){const pos=root.getObjectByName("place "+side).position;assert.ok(Math.hypot(pos.x-q.x,pos.z)>.071+dishRadius);}
  }
  ticket.release();assert.equal(root.visible,false);assert.equal(claims.size,0);assert.equal(ticket.draw(0),false);
 });
}
test("Blocked, missing, occupied, single busy hand and absent receiver cannot start",()=>{
 for(const conditions of [{available:false},{dishReady:false},{Dorian:{rightBusy:true}},{Vesper:{leftBusy:true}},{Vesper:{available:false}},{blockedSeats:new Set([0])},{obstacles:[{x:0,z:.13,radius:.03}]}]){
  const {room,claims}=setup();assert.equal(room.offer(passDishTake(),conditions),null);assert.equal(claims.size,0);
 }
 const {scene,room}=setup();scene.children[0].getObjectByName("dish rim").visible=false;assert.equal(room.offer(passDishTake()),null);
});
test("Cancelled or stale invitation cannot own a dish; late occupancy prevents acceptance",()=>{
 const {room,claims}=setup(),take=passDishTake(),state={Vesper:{available:true}};
 const invite=room.offer(take,state);assert.ok(invite);assert.equal(room.offer(take),null);invite.cancel();assert.equal(invite.accept("Vesper"),null);
 const next=room.offer(take,state);state.Vesper.available=false;assert.equal(next.accept("Vesper"),null);assert.equal(claims.size,0);
 state.Vesper.available=true;const last=room.offer(take,state);claims.set("table","other");assert.equal(last.accept("Vesper"),null);assert.deepEqual([...claims],[["table","other"]]);
});
test("Shared table contends across previews; interruption releases only this ticket and stale ticket cannot clear successor",()=>{
 const {scene,claims,room,cafeTable}=setup(),other=passDishRoom(scene,cafeTable,claims),take=passDishTake(),cond={Vesper:{available:true}};
 const ticket=room.offer(take,cond).accept("Vesper");assert.ok(ticket.draw(4.66));
 assert.equal(other.offer(take),null);assert.equal(portionRoom(scene,cafeTable,claims).reserve(portionTake(),"Dorian"),null);
 assert.equal(setPlacesRoom(scene,claims).reserve(setPlacesTake(),"Dorian"),null);
 cond.Vesper.available=false;claims.set("table","other");assert.equal(ticket.draw(4.7),false);assert.deepEqual([...claims],[["table","other"]]);claims.delete("table");
 const next=other.offer(take).accept("Vesper");assert.ok(next.draw(5));ticket.release();assert.ok(next.draw(5.1));next.release();assert.equal(claims.size,0);
});
test("Displaced dish during handoff cannot be overwritten or replayed until repaired",()=>{
 const {scene,room,claims}=setup(),take=passDishTake(),ticket=room.offer(take).accept("Vesper");
 assert.ok(ticket.draw(4.66));const dish=scene.children[0].getObjectByName("shared serving dish");dish.position.x+=.03;
 assert.equal(ticket.draw(4.7),false);assert.equal(claims.size,0);near(dish.position.x,.03);assert.equal(room.offer(take),null);
});
