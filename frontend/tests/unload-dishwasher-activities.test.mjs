import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Box3,Vector3} from "three";
import {dishwasherTake,dishwasherState,dishwasherUnloadTake as take,dishwasherUnloadState as state,dishwasherGeometry as g} from "../previews/home-greetings/dishwasher-motion.mjs";
import {dishwasherRoom} from "../previews/home-greetings/dishwasher-room.mjs";
import {rinseCupRoom} from "../previews/home-greetings/rinse-cup-room.mjs";
import {washDishesRoom} from "../previews/home-greetings/wash-dishes-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {scanDishwasherContact} from "../previews/home-greetings/dishwasher-contact-check.mjs";
const ready=()=>({clean:true,cycleComplete:true});
const setup=()=>{const scene=new Scene(),dining=new Map(),kitchen=new Map(),room=dishwasherRoom(scene,dining,kitchen,"unload");return {scene,dining,kitchen,room};};
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test("Unload has independent preview ID and both hero audit variants; load remains registered",()=>{
  const jobs=suite({loadDishwasher:dishwasherTake,unloadDishwasher:take});
  assert.deepEqual(jobs.map(j=>[j.id,j.partner]),[["loadDishwasher","Vesper"],["loadDishwasher","Dorian"],["unloadDishwasher","Vesper"],["unloadDishwasher","Dorian"]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())test(hero+" picks the same clean cup off the rack and sets it upright on the counter",()=>{
  const {scene,dining,kitchen,room}=setup(),ticket=room.reserve(hero,ready());assert.ok(ticket);
  const cup=scene.getObjectByName("dishwasher clean cup"),root=cup.parent,rack=root.getObjectByName("rack floor"),counter=root.getObjectByName("counter top");
  assert.equal(cup.getObjectByName("used cup residue"),undefined);
  const owners=[];let prev=null;
  for(let i=0;i<=Math.ceil(take.duration*60);i++){
    const t=Math.min(take.duration,i/60),q=state(t),p=partnerPose("unloadDishwasher",t,role,false,take);
    assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
    assert.equal(p.id,"unloadDishwasher");near(p.t,t);
    assert.equal(root.getObjectsByProperty("name","dishwasher clean cup").length,1);
    assert.equal(cup.parent,root);assert.equal(cup.userData.owner,q.owner);
    assert.deepEqual(cup.position.toArray(),q.center);near(cup.rotation.x,q.tilt);
    if(owners.at(-1)!==q.owner)owners.push(q.owner);
    assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
    assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    if(q.owner==="counter"){
      near(q.tilt,0);assert.deepEqual(q.center,g.dock);
      near(new Box3().setFromObject(cup,true).min.y,new Box3().setFromObject(counter,true).max.y,.0005);
    }else if(q.owner==="right")near(q.grip,1);
    else{
      assert.deepEqual(q.center,g.slot);assert.ok(Math.cos(q.tilt)<0);
      near(new Box3().setFromObject(cup,true).min.y,new Box3().setFromObject(rack,true).max.y,.0005);
    }
    if(prev){
      assert.ok(new Vector3(...q.center).distanceTo(new Vector3(...prev.center))<.02);
      assert.ok(Math.abs(q.tilt-prev.tilt)<.1);
    }prev=q;
  }
  assert.deepEqual(owners,["upper rack","right","counter"]);
  assert.equal(state(0).grip,0);assert.equal(state(take.duration).grip,0);
  for(const right of [true,false]){
    const hand=t=>handTarget(partnerPose("unloadDishwasher",t,role,false,take),right,role?1.36:1.46,.58,.05);
    const original=t=>handTarget(partnerPose("loadDishwasher",t,role,false,dishwasherTake),right,role?1.36:1.46,.58,.05);
    assert.deepEqual(hand(0),hand(take.duration));
    for(const t of [0,1,2.42,3.95,4.75,5.25,6.05,7.15,7.74,8.8])assert.deepEqual(hand(t),original(state(t).motionTime));
    if(!right)assert.deepEqual(hand(0).palm,hand(4.75).palm);
  }
  assert.ok(ticket.draw(0));assert.equal(cup.userData.owner,"upper rack");
  ticket.release();assert.equal(dining.size+kitchen.size,0);assert.equal(root.visible,false);
});
test("Rack extraction follows the locating tine axis, then the mouth becomes upright",()=>{
  const q=state(take.duration-4.05),v=new Vector3(...q.center).sub(new Vector3(...g.slot));
  near(v.length(),.052);near(v.clone().normalize().dot(new Vector3(0,-Math.cos(g.tilt),-Math.sin(g.tilt))),1);
  assert.equal(state(3.85).owner,"upper rack");assert.equal(state(4.15).owner,"right");
  assert.equal(state(6.1).tilt,0);assert.equal(state(7.2).owner,"counter");
});
test("Unload is clean and completed-cycle only; unavailable resources fail without taking claims",()=>{
  for(const c of [{},{clean:true},{cycleComplete:true},{clean:"true",cycleComplete:true},{clean:false,cycleComplete:true},{clean:true,cycleComplete:false},...[
    {slotHasCup:false},{counterClear:false},{available:false},{actorAvailable:false},{cupMissing:true},{cupDropped:true},{cupOccupied:true},{dishwasherMissing:true},{dishwasherOccupied:true},{running:true},{drawerOpen:false},{rightBusy:true},{leftBusy:true},{routeBlocked:true},{obstacles:[null]},{obstacles:[{x:0,z:.2,radius:.1}]},{obstacles:"bad"}
  ].map(c=>({...ready(),...c}))]){
    const {room,dining,kitchen}=setup();assert.equal(room.reserve("Vesper",c),null);assert.equal(dining.size+kitchen.size,0);
  }
});
test("Cancel before, during and after contact returns this preview's cup to rack; replay resets",()=>{
  for(const t of [1,3.4,3.95,4.75,5.5,7.15,7.8,8.8]){
    const {scene,room,dining,kitchen}=setup(),c=ready(),a=room.reserve("Vesper",c);assert.ok(a.draw(t));
    c.cycleComplete=false;assert.equal(a.draw(t+.01),false);
    const cup=scene.getObjectByName("dishwasher clean cup");assert.deepEqual(cup.position.toArray(),g.slot);assert.equal(cup.userData.owner,"upper rack");assert.equal(cup.parent.visible,false);
    assert.equal(dining.size+kitchen.size,0);const b=room.reserve("Dorian",ready());assert.ok(b);a.release();assert.ok(b.draw(4.75));b.release();
  }
});
test("Local load/unload, wash and rinse contend; a lost claim does not release the new claimant",()=>{
  const {scene,dining,kitchen,room}=setup(),load=dishwasherRoom(scene,dining,kitchen),wash=washDishesRoom(scene,dining,kitchen),rinse=rinseCupRoom(scene,dining,kitchen);
  const t=room.reserve("Vesper",ready());assert.ok(t);
  assert.equal(room.reserve("Dorian",ready()),null);assert.equal(load.reserve("Dorian"),null);assert.equal(wash.reserve("Dorian"),null);assert.equal(rinse.reserve("Dorian"),null);
  assert.equal(scene.getObjectByName("Load dishwasher").visible,false);
  kitchen.set("dishwasher upper slot","new claimant");assert.equal(t.draw(4.75),false);assert.deepEqual([...kitchen],[["dishwasher upper slot","new claimant"]]);assert.equal(dining.size,0);
  kitchen.clear();
  for(const competitor of [load,wash,rinse]){const a=competitor.reserve("Dorian");assert.ok(a);assert.equal(room.reserve("Vesper",ready()),null);a.release();}
});
test("Lost clean state, blocked landing or moved fixture interrupts without inventing a replacement",()=>{
  for(const flag of ["clean","counterClear","slotHasCup"]){
    const {room,dining,kitchen}=setup(),c=ready(),a=room.reserve("Vesper",c);assert.ok(a.draw(4.75));c[flag]=false;assert.equal(a.draw(5),false);assert.equal(dining.size+kitchen.size,0);
  }
  for(const [name,mutate] of [["cup locating tine",o=>o.rotation.x+=.1],["dishwasher clean cup",o=>o.position.x+=.02],["rack floor",o=>o.removeFromParent()]]){
    const {scene,dining,kitchen,room}=setup(),a=room.reserve("Vesper",ready());assert.ok(a.draw(4.75));
    mutate(scene.getObjectByName(name));assert.equal(a.draw(5),false);assert.equal(dining.size+kitchen.size,0);
  }
  assert.throws(()=>scanDishwasherContact({hero:"Vesper",root:new Scene(),ticket:{},station:new Scene(),cup:new Scene(),mode:"unload"}),/visible fitted hands and clothing/);
  assert.throws(()=>dishwasherRoom(new Scene(),new Map(),new Map(),"unknown"),/Unknown dishwasher/);
});
