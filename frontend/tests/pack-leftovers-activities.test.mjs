import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Mesh,BoxGeometry,MeshBasicMaterial} from "three";
import {packKinds,packBox,packLeftoversTake,packLeftoversState} from "../previews/home-greetings/pack-leftovers-motion.mjs";
import {packLeftoversRoom} from "../previews/home-greetings/pack-leftovers-room.mjs";
import {portionRoom} from "../previews/home-greetings/portion-room.mjs";
import {portionTake,servingPlate} from "../previews/home-greetings/portion-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {reservePour} from "../previews/home-greetings/pour-motion.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);
function setup(){
 const scene=new Scene(),claims=new Map(),cafeTable=group=>{
   const m=new Mesh(new BoxGeometry(.7,.03,.7),new MeshBasicMaterial());m.position.y=.775;group.add(m);
 };
 return {scene,claims,cafeTable,room:packLeftoversRoom(scene,cafeTable,claims)};
}
test("Pack leftovers is an independent solo take for both heroes and food variants",()=>{
 const jobs=suite({packLeftovers:packLeftoversTake()});
 assert.deepEqual(jobs.map(({take,partner})=>[take.kind,partner]),[["roll","Dorian"],["roll","Vesper"],["fruit","Dorian"],["fruit","Vesper"]]);
 assert.equal(new Set(jobs.map(j=>j.label)).size,4);
 assert.throws(()=>packLeftoversTake("liquid"),RangeError);
 assert.equal(reservePour("packLeftovers","Dorian",new Map(),{jug:true,cup:true,seat:true}),null);
});
for(const kind of packKinds){
 test(kind+" moves from dish to one hand to box; the rim is cleared and the portion fits",()=>{
  const take=packLeftoversTake(kind),start=packLeftoversState(0,take),end=packLeftoversState(take.duration,take);
  near(start.center[1]-start.halfHeight,servingPlate[1]);near(end.center[1]-end.halfHeight,packBox.floor);
  for(let i=0;i<=408;i++){
   const q=packLeftoversState(i/60,take);
   assert.equal(q.count,1);
   if(q.owner==="leftover dish")assert.deepEqual(q.center,start.center);
   if(q.owner==="food box")assert.deepEqual(q.center,end.center);
   if(q.owner==="right")assert.equal(q.grip,1);
   if(q.t>=2.27&&q.t<=3.40)assert.ok(q.center[1]-q.halfHeight>packBox.wallTop);
   if(q.t>=3.40){
    assert.ok(Math.abs(q.center[0]-packBox.x)+q.radius<packBox.width/2-.004);
    assert.ok(Math.abs(q.center[2]-packBox.z)+q.radius<packBox.depth/2-.004);
   }
  }
  assert.deepEqual(packLeftoversState(-1,take),start);assert.deepEqual(packLeftoversState(50,take),end);
 });
 for(const role of [0,1])test(kind+" keeps its fitted grasp and planted feet, and both arms return for "+role,()=>{
  const take=packLeftoversTake(kind),pose=t=>partnerPose("packLeftovers",t,role,false,take),hand=(t,right)=>handTarget(pose(t),right,role?1.36:1.46,.58,.05);
  for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
  let grip,previous;for(let i=0;i<=408;i++){
   const t=i/60,p=pose(t),q=p.portion,r=hand(t,true);
   assert.deepEqual(p.feet,[[-.13,0,0],[-.13,0,0]]);assert.equal(p.sit,1);
   assert.equal(hand(t,false).wrap,0);
   if(previous)assert.ok(Math.hypot(...r.palm.map((v,j)=>v-previous.palm[j]))<.03);
   previous=r;
   assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
   if(q.owner==="right"){
    assert.equal(r.wrap,1);
    const rel=[r.palm[0]-p.gap+q.center[0],r.palm[1]-q.center[1],r.palm[2]+q.center[2]];
    grip??=rel;rel.forEach((v,j)=>near(v,grip[j]));
   }
  }
 });
}
test("One mesh moves deterministically through seek and rewind; no clone or lid magically appears",()=>{
 const {room,scene}=setup(),take=packLeftoversTake("fruit"),ticket=room.reserve(take,"Vesper"),root=scene.children[0],food=root.getObjectByName("leftover portion");
 for(const t of [0,2.3,4.24,6.8,3.2,0,6.8]){
  assert.ok(ticket.draw(t));const q=packLeftoversState(t,take);
  assert.deepEqual(food.position.toArray(),q.center);assert.equal(food.userData.owner,q.owner);
  assert.equal(food.children.filter(o=>o.visible).length,1);
 }
 ticket.release();assert.equal(root.visible,false);
 assert.equal(food.userData.owner,"leftover dish");
});
test("Unavailable food, box, busy hands, blocked route or missing fixture prevent a reservation",()=>{
 for(const c of [{available:false},{actorAvailable:false},{occupiedSeat:true},{rightBusy:true},{leftBusy:true},{emptyServing:true},{boxOccupied:true},{boxClosed:true},{boxMissing:true},{foodMissing:true},{obstacles:[{x:.15,z:.06,radius:.02}]}]){
  const {room,claims}=setup();assert.equal(room.reserve(packLeftoversTake(),"Dorian",c),null);assert.equal(claims.size,0);
 }
 const {room,scene}=setup();scene.children[0].getObjectByName("food box").removeFromParent();assert.equal(room.reserve(packLeftoversTake(),"Vesper"),null);
});
test("Local table contention and disconnect rollback release only the ticket's own claims",()=>{
 const {scene,room,claims,cafeTable}=setup(),nextRoom=packLeftoversRoom(scene,cafeTable,claims),portion=portionRoom(scene,cafeTable,claims),condition={actorAvailable:true};
 const take=packLeftoversTake(),ticket=room.reserve(take,"Dorian",condition);
 assert.ok(ticket.draw(2.3));assert.equal(nextRoom.reserve(take,"Vesper"),null);assert.equal(portion.reserve(portionTake(),"Vesper"),null);
 claims.set("table","other");condition.actorAvailable=false;assert.equal(ticket.draw(2.6),false);assert.deepEqual([...claims],[["table","other"]]);claims.delete("table");
 const next=nextRoom.reserve(take,"Vesper");assert.ok(next);ticket.release();assert.ok(next.draw(4.24));next.release();assert.equal(claims.size,0);
});
test("External displacement of box or portion interrupts rather than repairing someone else's item",()=>{
 for(const name of ["food box","leftover portion"]){
  const {scene,room,claims}=setup(),ticket=room.reserve(packLeftoversTake(),"Vesper");assert.ok(ticket.draw(2.5));
  const object=scene.children[0].getObjectByName(name);object.position.x+=.03;const at=object.position.x;
  assert.equal(ticket.draw(3),false);assert.equal(object.position.x,at);assert.equal(claims.size,0);assert.equal(room.reserve(packLeftoversTake(),"Vesper"),null);
 }
});
