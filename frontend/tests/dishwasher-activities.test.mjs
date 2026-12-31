import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Box3,Vector3} from "three";
import {dishwasherTake as take,dishwasherState,dishwasherGeometry as g} from "../previews/home-greetings/dishwasher-motion.mjs";
import {dishwasherRoom} from "../previews/home-greetings/dishwasher-room.mjs";
import {rinseCupRoom} from "../previews/home-greetings/rinse-cup-room.mjs";
import {washDishesRoom} from "../previews/home-greetings/wash-dishes-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {scanDishwasherContact} from "../previews/home-greetings/dishwasher-contact-check.mjs";
const setup=()=>{const scene=new Scene(),dining=new Map(),kitchen=new Map(),room=dishwasherRoom(scene,dining,kitchen);return {scene,dining,kitchen,room};};
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test("Load dishwasher is separate from the cup-rinse action and registered for both heroes",()=>{
  assert.deepEqual(suite({loadDishwasher:take}).map(j=>[j.id,j.partner]),[["loadDishwasher","Vesper"],["loadDishwasher","Dorian"]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())test(hero+" loads one used cup into a pre-opened upper rack, then releases and recovers",()=>{
  const {scene,dining,kitchen,room}=setup(),ticket=room.reserve(hero);assert.ok(ticket);
  const cup=scene.getObjectByName("dishwasher used cup"),rack=scene.getObjectByName("rack floor"),counter=scene.getObjectByName("counter top"),root=cup.parent;
  const owners=[];
  for(let i=0;i<=Math.ceil(take.duration*60);i++){
    const t=Math.min(take.duration,i/60),q=dishwasherState(t),p=partnerPose("loadDishwasher",t,role,false,take);
    assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
    assert.equal(root.getObjectsByProperty("name","dishwasher used cup").length,1);
    assert.equal(cup.parent,root);assert.equal(cup.userData.owner,q.owner);
    assert.deepEqual(cup.position.toArray(),q.center);near(cup.rotation.x,q.tilt);
    if(owners.at(-1)!==q.owner)owners.push(q.owner);
    assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
    assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    if(q.owner==="counter"){
      assert.deepEqual(q.center,g.dock);near(q.tilt,0);
      near(new Box3().setFromObject(cup,true).min.y,new Box3().setFromObject(counter,true).max.y,.0005);
    }else if(q.owner==="right")assert.equal(q.grip,1);
    else{
      assert.deepEqual(q.center,g.slot);assert.ok(Math.cos(q.tilt)<0,"mouth points down");
      near(new Box3().setFromObject(cup,true).min.y,new Box3().setFromObject(rack,true).max.y,.0005);
    }
  }
  assert.deepEqual(owners,["counter","right","upper rack"]);
  assert.equal(dishwasherState(take.duration).grip,0);
  for(const right of [true,false]){
    const hand=t=>handTarget(partnerPose("loadDishwasher",t,role,false,take),right,role?1.36:1.46,.58,.05);
    assert.deepEqual(hand(0),hand(take.duration));
    if(!right)assert.deepEqual(hand(0).palm,hand(4.85).palm);
  }
  assert.ok(ticket.draw(0));assert.equal(cup.userData.owner,"counter");
  ticket.release();assert.equal(dining.size+kitchen.size,0);assert.equal(root.visible,false);
});
test("Final cup placement follows the locating tine axis and cup grip rotates continuously",()=>{
  const q=dishwasherState(4.05),v=new Vector3(...q.center).sub(new Vector3(...g.slot));
  near(v.length(),.052);near(v.clone().normalize().dot(new Vector3(0,-Math.cos(g.tilt),-Math.sin(g.tilt))),1);
  for(let i=1;i<take.duration*60;i++){
    const t=i/60,q=dishwasherState(t),before=dishwasherState(t-1/60);
    assert.ok(new Vector3(...q.center).distanceTo(new Vector3(...before.center))<.02);
    assert.ok(Math.abs(q.tilt-before.tilt)<.1);
  }
});
test("Missing or occupied cup/appliance, closed, running or full drawer, busy hands and obstruction deny reservation",()=>{
  for(const c of [{available:false},{actorAvailable:false},{cupMissing:true},{cupDropped:true},{cupOccupied:true},{dishwasherMissing:true},{dishwasherOccupied:true},{running:true},{drawerOpen:false},{slotAvailable:false},{rightBusy:true},{leftBusy:true},{routeBlocked:true},{obstacles:[null]},{obstacles:[{x:0,z:.2,radius:.1}]},{obstacles:"bad"}]){
    const {room,dining,kitchen}=setup();assert.equal(room.reserve("Vesper",c),null);assert.equal(dining.size+kitchen.size,0);
  }
});
test("Interrupt at grip, lift, inversion, placement, release or return rolls back the preview, only its own claims",()=>{
  for(const t of [1.5,2.2,3.4,4.85,5.35,7]){
    const {scene,room,dining,kitchen}=setup(),c={},a=room.reserve("Vesper",c);assert.ok(a.draw(t));
    c.drawerOpen=false;assert.equal(a.draw(t+.01),false);
    const cup=scene.getObjectByName("dishwasher used cup");assert.deepEqual(cup.position.toArray(),g.dock);assert.equal(cup.parent.visible,false);
    assert.equal(dining.size+kitchen.size,0);
    const b=room.reserve("Dorian");assert.ok(b);a.release();assert.ok(b.draw(3.4));b.release();
  }
});
test("Dishwasher, wash and rinse contend for the island, and a replacement claimant remains untouched",()=>{
  const {scene,dining,kitchen,room}=setup(),wash=washDishesRoom(scene,dining,kitchen),rinse=rinseCupRoom(scene,dining,kitchen);
  const ticket=room.reserve("Vesper");assert.ok(ticket);assert.equal(room.reserve("Dorian"),null);assert.equal(wash.reserve("Dorian"),null);assert.equal(rinse.reserve("Dorian"),null);
  kitchen.set("dishwasher upper slot","other");assert.equal(ticket.draw(2.5),false);assert.deepEqual([...kitchen],[["dishwasher upper slot","other"]]);assert.equal(dining.size,0);
  kitchen.clear();const w=wash.reserve("Dorian");assert.ok(w);assert.equal(room.reserve("Vesper"),null);w.release();
  const r=rinse.reserve("Dorian");assert.ok(r);assert.equal(room.reserve("Vesper"),null);r.release();
});
test("Moved tine, moved cup, missing rack and newly blocked aisle fail closed",()=>{
  for(const [name,mutate] of [["cup locating tine",o=>o.rotation.x+=.1],["dishwasher used cup",o=>o.position.x+=.02],["rack floor",o=>o.removeFromParent()]]){
    const {scene,dining,kitchen,room}=setup(),a=room.reserve("Vesper");assert.ok(a.draw(3));mutate(scene.getObjectByName(name));assert.equal(a.draw(3.1),false);assert.equal(dining.size+kitchen.size,0);
  }
  const {room,dining,kitchen}=setup(),c={obstacles:[]},a=room.reserve("Vesper",c);assert.ok(a.draw(2));c.obstacles.push({x:0,z:0,radius:.05});assert.equal(a.draw(2.1),false);assert.equal(dining.size+kitchen.size,0);
  assert.throws(()=>scanDishwasherContact({hero:"Vesper",root:new Scene(),ticket:{},station:new Scene(),cup:new Scene()}),/visible fitted hands and clothing/);
});
