import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3,Box3} from "three";
import {rinseCupTake as take,rinseCupState,rinseCupGeometry as g,rotateRinseGrip} from "../previews/home-greetings/rinse-cup-motion.mjs";
import {rinseCupRoom} from "../previews/home-greetings/rinse-cup-room.mjs";
import {washDishesRoom} from "../previews/home-greetings/wash-dishes-room.mjs";
import {carryDishesRoom} from "../previews/home-greetings/carry-dishes-room.mjs";
import {carryDishesTake} from "../previews/home-greetings/carry-dishes-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {cupSurfaceDistance,cupGripDistance,scanRinseCupContact} from "../previews/home-greetings/rinse-cup-contact-check.mjs";
const setup=()=>{const scene=new Scene(),dining=new Map(),kitchen=new Map(),room=rinseCupRoom(scene,dining,kitchen);return {scene,dining,kitchen,room};};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test("Rinse a cup registers independent cases for both heroes, not Rinse mouth",()=>{
  assert.deepEqual(suite({rinseCup:take}).map(j=>[j.id,j.partner]),[["rinseCup","Vesper"],["rinseCup","Dorian"]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())test(hero+" rinses and drains one cup, contacts before lift and recovers after release",()=>{
  const {scene,dining,kitchen,room}=setup(),ticket=room.reserve(hero);assert.ok(ticket);
  const cup=scene.getObjectByName("used rinse cup"),board=scene.getObjectByName("drainboard"),
    stream=scene.getObjectByName("tap stream"),out=scene.getObjectByName("cup drain stream"),root=cup.parent;
  const owners=[];let previous=rinseCupState(0),seenFill=false,seenDrain=false,seenSwirl=false;
  for(let i=0;i<=Math.ceil(take.duration*60);i++){
    const t=Math.min(take.duration,i/60),q=rinseCupState(t),p=partnerPose("rinseCup",t,role,false,take);
    assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
    assert.equal(cup.parent,root);assert.equal(root.getObjectsByProperty("name","used rinse cup").length,1);
    assert.deepEqual(cup.position.toArray(),q.center);near(cup.rotation.x,q.tilt);assert.equal(cup.userData.owner,q.owner);
    assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
    assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    if(owners.at(-1)!==q.owner)owners.push(q.owner);
    if(q.owner==="drainboard"){
      near(new Box3().setFromObject(cup,true).min.y,new Box3().setFromObject(board,true).max.y);
      assert.deepEqual(q.center,g.dock);assert.equal(q.tilt,0);
    }else assert.equal(q.grip,1);
    assert.equal(stream.visible,q.filling>0);assert.equal(out.visible,q.draining>0);
    assert.ok(q.fill>=0&&q.fill<=.6);assert.ok(q.residue<=previous.residue);
    if(q.filling>0){seenFill=true;assert.equal(q.owner,"right");assert.equal(q.tilt,0);near(q.center[0],g.tap[0]);near(q.center[2],g.tap[2]);}
    if(q.draining>0){
      seenDrain=true;assert.equal(q.owner,"right");assert.ok(q.fill<=previous.fill);
      assert.ok(q.tilt<-.5);assert.ok(out.position.z<.183&&out.position.z>-.263);
      near(out.position.y-out.scale.y/2,g.basinFloor);
    }
    if(t>=4&&t<=5.05&&Math.abs(q.tilt)>.08){seenSwirl=true;assert.equal(q.filling+q.draining,0);}
    if(t>=6.34){assert.equal(q.fill,0);assert.equal(q.residue,0);}
    previous=q;
  }
  assert.ok(seenFill&&seenDrain&&seenSwirl);assert.deepEqual(owners,["drainboard","right","drainboard"]);
  for(const right of [true,false]){
    const hand=t=>handTarget(partnerPose("rinseCup",t,role,false,take),right,role?1.36:1.46,.58,.05);
    assert.deepEqual(hand(0),hand(take.duration));
    if(!right)assert.deepEqual(hand(0).palm,hand(5.85).palm,"free hand stays outside torso");
  }
  assert.ok(ticket.draw(0));assert.equal(rinseCupState(0).residue,1);ticket.release();assert.equal(dining.size+kitchen.size,0);assert.equal(root.visible,false);
});
test("The cup is hollow, has a bottom, and opposed grasp rejects single-sided/rim-only contact",()=>{
  const h=g.height/2;
  assert.ok(cupSurfaceDistance(new Vector3(0,0,0))>.02);
  assert.ok(cupSurfaceDistance(new Vector3(0,-h+g.wall/2,0))<0);
  assert.ok(cupSurfaceDistance(new Vector3(g.radius-g.wall/2,0,0))<0);
  near(cupGripDistance(new Vector3(-g.radius,0,0),"thumb"),0);
  near(cupGripDistance(new Vector3(g.radius,0,0),"opposed"),0);
  assert.ok(cupGripDistance(new Vector3(g.radius,0,0),"thumb")>.0025);
  assert.ok(cupGripDistance(new Vector3(0,0,g.radius),"opposed")>.0025);
  assert.ok(cupGripDistance(new Vector3(-g.radius,h+.01,0),"thumb")>.0025);
  assert.throws(()=>scanRinseCupContact({hero:"Vesper",root:new Scene(),ticket:{},station:new Scene(),cup:new Scene()}),/visible fitted hands and clothing/);
});
test("Drain rotation keeps hand position and palm plane rigid relative to cup",()=>{
  const q=rinseCupState(5.85),p=[q.center[0]+.03,q.center[1],q.center[2]+.06],a=[1,0,0],n=[0,0,-1];
  rotateRinseGrip(q,p,a,n);near(Math.hypot(...p.map((v,i)=>v-q.center[i])),Math.hypot(.03,.06));
  near(Math.hypot(...a),1);near(Math.hypot(...n),1);near(a.reduce((x,v,i)=>x+v*n[i],0),0);
  assert.ok(q.tilt<-Math.PI/2,"mouth must tilt beyond horizontal to drain");
});
test("Missing item, occupied cup/sink, either busy hand, obstructed approach and absent water deny atomically",()=>{
  for(const c of [{available:false},{actorAvailable:false},{cupMissing:true},{cupOccupied:true},{sinkMissing:true},{sinkOccupied:true},{tapMissing:true},{waterUnavailable:true},{rightBusy:true},{leftBusy:true},{routeBlocked:true},{cupDropped:true},{obstacles:[null]},{obstacles:[{x:0,z:.2,radius:.12}]},{obstacles:"bad"}]){
    const {room,dining,kitchen}=setup();assert.equal(room.reserve("Vesper",c),null);assert.equal(dining.size+kitchen.size,0);
  }
});
test("Interrupt at grip, fill, swirl, drain, set-down or release stops both streams and clears only this claim",()=>{
  for(const t of [1.5,2.9,4.2,5.85,7.4,7.7,8.7]){
    const {scene,room,dining,kitchen}=setup(),c={},a=room.reserve("Vesper",c);assert.ok(a.draw(t));
    c.cupDropped=true;assert.equal(a.draw(t+.01),false);
    assert.equal(scene.getObjectByName("tap stream").visible,false);assert.equal(scene.getObjectByName("cup drain stream").visible,false);
    assert.deepEqual(scene.getObjectByName("used rinse cup").position.toArray(),g.dock);assert.equal(dining.size+kitchen.size,0);
    const b=room.reserve("Dorian");assert.ok(b);a.release();assert.ok(b.draw(2.9));b.release();
  }
});
test("Two preview actors cannot reserve the same basin; wash, carry and rinse contend on common station keys",()=>{
  const {scene,dining,kitchen,room}=setup(),wash=washDishesRoom(scene,dining,kitchen),carry=carryDishesRoom(scene,dining,kitchen);
  const a=room.reserve("Vesper");assert.ok(a);assert.equal(room.reserve("Dorian"),null);assert.equal(wash.reserve("Dorian"),null);assert.equal(carry.reserve(carryDishesTake(),"Dorian"),null);
  kitchen.set("sink","other actor");assert.equal(a.draw(2.9),false);assert.deepEqual([...kitchen],[["sink","other actor"]]);assert.equal(dining.size,0);
  kitchen.clear();const b=wash.reserve("Dorian");assert.ok(b);assert.equal(room.reserve("Vesper"),null);b.release();
  const c=carry.reserve(carryDishesTake(),"Dorian");assert.ok(c);assert.equal(room.reserve("Vesper"),null);c.release();
});
test("Fixture movement, removal, and a newly blocked route invalidate only the current reservation",()=>{
  for(const [name,mutate] of [["used rinse cup",o=>o.position.x+=.02],["tap stem",o=>o.visible=false],["drainboard",o=>o.removeFromParent()]]){
    const {scene,room,dining,kitchen}=setup(),a=room.reserve("Vesper");assert.ok(a.draw(3));mutate(scene.getObjectByName(name));assert.equal(a.draw(3.1),false);assert.equal(dining.size+kitchen.size,0);
  }
  const {room,kitchen,dining}=setup(),c={obstacles:[{x:-1,z:0,radius:.1}]},a=room.reserve("Vesper",c);
  assert.ok(a.draw(2));c.obstacles.push({x:0,z:0,radius:.1});assert.equal(a.draw(2.1),false);assert.equal(dining.size+kitchen.size,0);
});
