import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { boilTake, boilState, boilParticle, dial, pot } from "../previews/home-greetings/boil-motion.mjs";
import { boilRoom } from "../previews/home-greetings/boil-room.mjs";
import { flipRoom } from "../previews/home-greetings/flip-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(){
  const scene=new Scene(),locks=new Map(),room=boilRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name),
    items:name=>root.getObjectsByProperty("name",name)};
}

test("Both cooks are audited and playback stops with the heat off",()=>{
  assert.deepEqual(suite({boil:boilTake}).map(j=>j.label),["Boil water · Vesper","Boil water · Dorian"]);
  assert.deepEqual(boilState(-1),boilState(0));
  assert.deepEqual(boilState(20),boilState(8.8));
  assert.equal(boilState(8.8).power,0);
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("boil",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" rotates the dial only under a full right grip, with two smooth returns",()=>{
    const {room,root,item}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const point=new Vector3(),contact=[];
    let previous;
    for(let i=0;i<=528;i++){
      const t=i/60,p=pose(t),q=p.boil,key=hand(p,true);
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      item("dial").getWorldPosition(point);
      point.x*=sign;
      point.z*=sign;
      near(point.x,dial.x);
      near(point.z,dial.z);
      near(item("dial").rotation.y,-.56*q.power);
      if(q.power>0&&q.power<1)assert.equal(q.right.grip,1);
      const held=q.right.grip===1;
      if(contact.at(-1)!==held)contact.push(held);
      if(held){
        assert.equal(key.wrap,1);
        const delta=new Vector3(...key.palm).sub(point);
        near(delta.length(),role?.06074:.06622);
        near(Math.atan2(delta.x,delta.z),item("dial").rotation.y-.18-(role?.2567:.355));
      }
      if(previous)assert.ok(previous.distanceTo(new Vector3(...key.palm))<.024);
      previous=new Vector3(...key.palm);
      assert.equal(hand(p,false).wrap,0);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
    }
    assert.deepEqual(contact,[false,true,false,true,false]);
    for(const right of [true,false])for(const t of [4.4,8.8]){
      assert.deepEqual(hand(pose(t),right),hand(pose(0),right));
    }
  });

  test(hero+" uses the calibrated wrist approach for both dial contacts",()=>{
    // The positive start angle forced 60 degrees of bend on the fitted rig.
    for(const t of [1.1,1.5,7.3,7.7]){
      const q=pose(t).boil;
      near(q.right.yaw,-.18);
      assert.ok(pose(t).squat>=.098);
    }
  });
}

test("The final heat segment switches off exactly at 7.24 seconds, before the steam clears",()=>{
  const {room,items,item}=setup(),ticket=room.reserve("Dorian");
  const bars=()=>items("power").filter(m=>m.material.color.getHex()===0xf88743).length;
  const initial=item("burner").material.color.clone();
  for(const [t,count] of [[0,0],[2.11,4],[6.69,4],[7.239,1],[7.24,0],[8.8,0]]){
    ticket.draw(t);
    assert.equal(bars(),count);
    if(!count)assert.ok(initial.equals(item("burner").material.color));
    if(t===7.24)assert.ok(items("steam").some(m=>m.visible));
  }
  assert.ok([...items("steam"),...items("bubble")].every(m=>!m.visible));
});

test("Bubbles remain inside the rim and the simmer builds before the rolling boil",()=>{
  assert.ok(boilState(3.3).boil>0&&boilState(3.3).boil<boilState(5).boil);
  for(let i=0;i<=528;i++){
    const q=boilState(i/60);
    for(let j=0;j<40;j++){
      const {x,y,z,size}=boilParticle(q,j,false);
      assert.ok(Math.hypot(x-pot.x,z-pot.z)+size<pot.radius-.007);
      assert.ok(y+size<pot.top);
    }
  }
});

test("Seeking back through steam reconstructs the same boil and never duplicates water",()=>{
  const {room,items}=setup(),ticket=room.reserve("Vesper");
  function snapshot(){
    ticket.draw(5);
    assert.equal(items("water").length,1);
    return [...items("bubble"),...items("steam")].map(m=>[m.visible,...m.position,...m.scale]);
  }
  const before=snapshot();
  ticket.draw(8.8);
  ticket.draw(1.1);
  assert.deepEqual(snapshot(),before);
});

test("Missing, occupied or displaced fixtures and busy hands deny a partial claim",()=>{
  for(const key of ["pot","water","island","hob","dial","burner"]){
    const {room,locks,item}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Vesper"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).visible=false;
    assert.equal(room.reserve("Dorian"),null);
    item(key).visible=true;
    item(key).position.x+=.12;
    assert.equal(room.reserve("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Dorian",{[key]:true}),null);
});

test("Four headings reject a blocked route and reset heat when it closes mid-boil",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,root,room,locks,item}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Vesper",{obstacles});
    ticket.draw(4.2);
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(.35,.97,.438)));
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(4.3),false);
    assert.equal(locks.size,0);
    near(item("dial").rotation.y,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Interrupting either reach or the boil releases the local station without stealing a claim",()=>{
  const {room,locks,items,root,item}=setup(),other=flipRoom(new Scene(),locks);
  for(const t of [.6,1.81,2.4,4.94,6.3,7.1,7.55,8.1]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.reserve("Vesper"),null);
    locks.set("pot","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["pot","other"]]);
    near(item("dial").rotation.y,0);
    assert.equal(root.visible,false);
    assert.ok(items("steam").every(m=>!m.visible));
    locks.clear();
    const next=other.reserve("Vesper");
    ticket.release();
    assert.equal(locks.get("hob"),next);
    next.release();
  }
});
