import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { produceTake, produceState, boardTop, tapX, tapZ, pepperRadius } from "../previews/home-greetings/produce-motion.mjs";
import { produceRoom } from "../previews/home-greetings/produce-room.mjs";
import { fridgeRoom } from "../previews/home-greetings/fridge-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(),room=produceRoom(scene,locks),root=scene.children[0];
  const fruit=root.getObjectByName("pepper").parent,water=root.getObjectByName("stream");
  return {scene,room,root,fruit,water,locks};
}

test("Both fitted actors are covered and the rinse clock clamps to rest",()=>{
  const jobs=suite({produce:produceTake});
  assert.deepEqual(jobs.map(j=>j.partner).sort(),["Dorian","Vesper"]);
  assert.equal(new Set(jobs.map(j=>j.label)).size,2);
  assert.deepEqual(produceState(-1),produceState(0));
  assert.deepEqual(produceState(20),produceState(8.4));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" grips before lift, turns under the stream and releases on the board",()=>{
    const {room,root,fruit,water}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const pose=t=>partnerPose("produce",t,role);
    const hands=p=>[true,false].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
    const owners=[],angles=[];
    let previous;
    for(let frame=0;frame<=504;frame++){
      const t=frame/60,p=pose(t),q=p.produce;
      assert.equal(ticket.draw(t),true);
      assert.equal(root.getObjectsByProperty("name","pepper").length,1);
      const pos=fruit.getWorldPosition(new Vector3());
      near(pos.x,sign*q.x);
      near(pos.z,sign*q.z);
      near(pos.y,q.y);
      near(fruit.rotation.y,q.yaw);
      assert.ok(pos.y>=boardTop+.06-1e-8);
      if(previous)assert.ok(previous.distanceTo(pos)<.01);
      previous=pos;
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      const [right,left]=hands(p);
      assert.equal(left.wrap,0);
      assert.ok(left.palm[0]-p.gap<.16 && left.palm[2]<=-.27);
      if(q.owner==="right"){
        assert.equal(q.grip,1);
        assert.equal(right.wrap,1);
        const [x,y,z]=right.palm;
        near(Math.hypot(x-q.x,z-q.z),role?.06074:.06622);
        near(Math.atan2(x-q.x,z-q.z)-q.yaw,role?-.2567:-.361);
        near(y,q.y);
      }else{
        near(q.y,boardTop+.06);
        near(q.z,.29);
      }
      assert.equal(water.visible,q.flow>0);
      if(water.visible){
        assert.equal(q.owner,"right");
        assert.ok(Math.hypot(q.x-tapX,q.z-tapZ)+.008<pepperRadius);
        near(water.position.y+water.scale.y/2,1.186);
        if(q.flow===1)near(water.position.y-water.scale.y/2,q.y+.055);
        angles.push(q.yaw);
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
    }
    assert.deepEqual(owners,["board","right","board"]);
    assert.ok(angles.length>110 && Math.max(...angles)-Math.min(...angles)>.44);
    assert.equal(pose(1.7).grip,1);
    assert.equal(pose(6.7).grip,1);
    assert.equal(pose(7.2).grip,0);
    assert.deepEqual(hands(pose(8.4)),hands(pose(0)));
    ticket.release();
  });
}

test("Missing items, busy hand, blocked workspace and occupied surfaces fail before locking",()=>{
  for(const part of ["board","pepper","stem","stream","tap","basin"]){
    const {root,room,locks}=setup();
    root.getObjectByName(part).removeFromParent();
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  const {room,locks}=setup();
  assert.equal(room.reserve("Vesper",{busyHand:true}),null);
  for(const k of ["island","tap","basin","pepper","board"]){
    locks.set(k,"other");
    assert.equal(room.reserve("Vesper"),null);
    assert.deepEqual([...locks],[[k,"other"]]);
    locks.clear();
  }
  for(const heading of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const c=Math.cos(heading),s=Math.sin(heading);
    const x=.37*c+.29*s,z=.29*c-.37*s;
    const obstacles=[{x:c*x-s*z,z:c*z+s*x,radius:.015}];
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
  assert.equal(locks.size,0);
});

test("Two local clients share the island and stale callbacks cannot restart water",()=>{
  for(const t of [1.3,1.75,3.93,5.22,6.75,7.4]){
    const a=setup(),b=setup(a.locks),fridge=fridgeRoom(new Scene(),a.locks);
    const first=a.room.reserve("Dorian");
    first.draw(t);
    assert.equal(b.room.reserve("Vesper"),null);
    assert.equal(fridge.reserve("groceries","Vesper"),null);
    first.release();
    assert.equal(a.water.visible,false);
    near(a.fruit.position.y,boardTop+.06);
    const next=b.room.reserve("Vesper");
    next.draw(4);
    first.release();
    assert.equal(first.draw(4),false);
    assert.equal(b.water.visible,true);
    assert.equal(a.locks.get("pepper"),next);
    next.release();
    assert.equal(a.locks.size,0);
  }
});

test("Rewind and loss of the pepper or tap during flow reset only this actor's claims",()=>{
  for(const missing of [true,false]){
    const {room,root,fruit,water,locks}=setup(),ticket=room.reserve("Dorian");
    ticket.draw(4);
    const before=fruit.position.clone();
    ticket.draw(7.8);
    assert.equal(water.visible,false);
    ticket.draw(4);
    assert.ok(fruit.position.equals(before));
    if(missing)root.getObjectByName("pepper").removeFromParent();
    else locks.set("tap","replacement");
    assert.equal(ticket.draw(4.1),false);
    assert.equal(water.visible,false);
    assert.equal(root.visible,false);
    assert.deepEqual([...locks],missing?[]:[["tap","replacement"]]);
  }
});
