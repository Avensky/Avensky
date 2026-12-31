import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { burntTake, burntState, burntParticle, burntPan } from "../previews/home-greetings/burnt-motion.mjs";
import { burntRoom } from "../previews/home-greetings/burnt-room.mjs";
import { boilRoom } from "../previews/home-greetings/boil-room.mjs";
import { boardTop } from "../previews/home-greetings/produce-motion.mjs";
import { expression, handTarget, partnerPose } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

function setup(locks=new Map()){
  const scene=new Scene(),room=burntRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:id=>root.getObjectByName(id)};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" vs "+b);

test("Burnt food is an original solo take on both heroes with an already unpowered hob",()=>{
  assert.deepEqual(suite({burnt:burntTake}).map(j=>j.label),
    ["Notice burnt food · Vesper","Notice burnt food · Dorian"]);
  assert.deepEqual(burntState(-2),burntState(0));
  assert.deepEqual(burntState(99),burntState(burntTake.duration));
  let previous=Infinity;
  for(let i=0;i<=444;i++){
    const q=burntState(i/60);
    assert.equal(q.burnt,true);
    assert.equal(q.heating,false);
    assert.ok(q.smoke<=previous&&q.smoke>0);previous=q.smoke;
    for(let j=0;j<16;j++){
      const w=burntParticle(q,j);
      assert.deepEqual(w,burntParticle(q,j));
      assert.ok(w.y>=burntPan.rim&&w.y<=burntPan.rim+.34&&w.size>=0&&w.opacity>=0&&w.opacity<=.32);
    }
  }
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
  test(hero+" notices smoke, recoils on planted feet, wafts with one hand and recovers",()=>{
    const rest=partnerPose("burnt",0,role);
    let prior=null,travel=0;
    for(let i=0;i<=444;i++){
      const t=i/60,p=partnerPose("burnt",t,role),r=hand(p,true),l=hand(p,false);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.deepEqual(l,hand(rest,false));
      assert.ok(Object.values(expression(p)).every(n=>Number.isFinite(n)&&n>=0&&n<=1));
      assert.equal(r.wrap,0);close(r.extend,.85*p.burnt.waft);assert.equal(l.extend,0);
      if(t>=2.14&&t<=3.89){
        assert.ok(r.palm[1]>burntPan.rim+.25);
        assert.ok(r.palm[2]>.20);
      }
      if(prior)travel+=Math.hypot(...r.palm.map((v,j)=>v-prior.palm[j]));
      prior=r;
    }
    assert.ok(travel>.9);
    assert.ok(partnerPose("burnt",1.82,role).bow<0);
    assert.ok(expression(partnerPose("burnt",1.48,role)).blink>.8);
    const last=partnerPose("burnt",7.4,role);
    assert.deepEqual(hand(last,true),hand(rest,true));assert.deepEqual(hand(last,false),hand(rest,false));
    close(last.gap,0);close(last.bow,0);close(last.pitch,0);
  });
}

test("The one charred meal remains inside the stationary pan and on the supported hob",()=>{
  const {room,root,item}=setup(),ticket=room.reserve("Vesper");
  const fixed=["pan","pan handle","burnt meal","burner","heat status"].map(id=>[item(id),item(id).position.clone(),item(id).quaternion.clone()]);
  const smoke=root.getObjectsByProperty("name","residual smoke");
  for(const t of [0,.97,2.81,7.4,1.82,0]){
    assert.ok(ticket.draw(t));root.updateMatrixWorld(true);
    for(const [mesh,position,rotation] of fixed){assert.ok(mesh.position.equals(position));assert.ok(mesh.quaternion.equals(rotation));}
    const pan=new Box3().setFromObject(item("pan"),true),meal=new Box3().setFromObject(item("burnt meal"),true);
    close(pan.min.y,boardTop);
    assert.ok(meal.min.x>pan.min.x&&meal.max.x<pan.max.x&&meal.min.z>pan.min.z&&meal.max.z<pan.max.z);
    assert.ok(root.getObjectsByProperty("name","burnt meal").length===1);
    assert.ok(root.getObjectsByProperty("name","pan handle").length===1);
    smoke.forEach((m,i)=>{const w=burntParticle(burntState(t),i);close(m.position.y,w.y);close(m.material.opacity,w.opacity);});
  }
  ticket.release();
  assert.equal(root.visible,false);
});

test("No reaction starts at a missing meal, busy hand, occupied hob or powered stove",()=>{
  for(const name of ["pan","pan handle","burnt meal","burner","heat status"]){
    const {room,item}=setup();item(name).removeFromParent();assert.equal(room.reserve("Dorian"),null,name);
  }
  for(const options of [{leftBusy:true},{rightBusy:true},{burnt:false},{powerOn:true}]){
    assert.equal(setup().room.reserve("Dorian",options),null);
  }
  const {room,scene,locks}=setup(),other=boilRoom(scene,locks);
  const ticket=room.reserve("Dorian");
  assert.equal(room.reserve("Vesper"),null);
  assert.equal(other.reserve("Vesper"),null);
  ticket.release();assert.ok(other.reserve("Vesper"));
});

test("An obstacle in the actor's local aisle rejects each heading and cancels an active take",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {room,root,scene,locks}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Dorian",{obstacles});assert.ok(ticket.draw(1.9));
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(.05,1,.29)));
    obstacles.push({x,z,radius:.02});
    assert.equal(ticket.draw(2),false);assert.equal(root.visible,false);assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Missing, contaminated or displaced items, power change and lost claims cancel and release",()=>{
  for(const fault of ["remove","move","rotate","power","not burnt","claim"]){
    const {room,root,item,locks}=setup(),options={burnt:true,powerOn:false};
    const ticket=room.reserve("Dorian",options);assert.ok(ticket.draw(2.8));
    if(fault==="remove")item("burnt meal").removeFromParent();
    if(fault==="move")item("pan").position.x+=.03;
    if(fault==="rotate")item("pan handle").rotation.y=.3;
    if(fault==="power")options.powerOn=true;
    if(fault==="not burnt")options.burnt=false;
    if(fault==="claim")locks.set("burnt meal","other");
    assert.equal(ticket.draw(3.1),false);assert.equal(root.visible,false);
    assert.equal(locks.size,fault==="claim"?1:0);if(fault==="claim")assert.equal(locks.get("burnt meal"),"other");
    assert.equal(ticket.draw(5),false);
  }
});

test("Interrupt, rewind and stale release preserve one meal and the new actor's claims",()=>{
  const {room,root,locks}=setup();
  for(const t of [.9,1.8,2.81,4.9,7.4]){
    const first=room.reserve("Dorian");assert.ok(first.draw(t));first.release();
    const second=room.reserve("Vesper");assert.ok(second.draw(0));first.release();
    assert.ok(second.draw(3));assert.equal(locks.get("pan"),second);
    assert.equal(root.getObjectsByProperty("name","burnt meal").length,1);
    second.release();assert.equal(locks.size,0);assert.equal(root.visible,false);
  }
});
