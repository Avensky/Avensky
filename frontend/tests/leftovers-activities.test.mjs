import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { island, jar, fridgeTakes } from "../previews/home-greetings/fridge-motion.mjs";
import { fridgeRoom } from "../previews/home-greetings/fridge-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";

function setup(occupied=new Map()){
  const scene=new Scene(),room=fridgeRoom(scene,occupied),root=scene.children[0];
  return {room,root,occupied,food:root.getObjectByName("leftovers"),counter:root.getObjectByName("island")};
}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+" differs from "+y);

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" grips a single jar before lifting and sets it down before letting go",()=>{
    const {room,root,food,counter}=setup(),ticket=room.reserve("leftovers",hero);
    const pose=t=>partnerPose("leftovers",t,role);
    const hands=p=>[false,true].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
    const sign=role?-1:1,owners=new Set();
    let previous;
    for(let i=0;i<=60*fridgeTakes.leftovers.duration;i++){
      const t=i/60,p=pose(t),q=p.fridge,f=q.food;
      ticket.draw(t);
      assert.ok(counter.visible && food.parent.visible);
      assert.equal(root.getObjectsByProperty("name","leftovers").length,1);
      const at=food.getWorldPosition(new Vector3());
      near(at.x,sign*f.x);
      near(at.y,f.y);
      near(at.z,sign*f.z);
      if(previous)assert.ok(previous.distanceTo(at)<.012);
      previous=at;
      owners.add(f.owner);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      if(f.x+.034>.661)assert.ok(f.y>=1.4);
      if(f.x+.034>.598)assert.ok(f.z-.034>-.091);
      assert.ok(f.y>=island.height-1e-8);
      if(f.owner==="shelf")assert.deepEqual(food.position.toArray(),jar.shelf);
      else if(f.owner==="island"){
        jar.place.forEach((v,j)=>near(food.position.getComponent(j),v));
        assert.ok(f.x+.034<island.end && f.z+.034<island.edge);
      }else{
        assert.equal(f.owner,"left");
        assert.equal(q.owner,"right");
        assert.equal(q.open,1);
        assert.equal(f.grip,1);
      }
      const [left,right]=hands(p);
      if(f.grip===1){
        assert.equal(left.wrap,1);
        assert.equal(right.wrap,1);
        near(Math.hypot(left.palm[0]-f.x,left.palm[2]-f.z),role?.06074:.067585);
        near(left.palm[1],f.y+.09);
        near(Math.hypot(right.palm[0]-q.x,right.palm[2]-q.z),role?.06074:.06627);
      }
    }
    assert.deepEqual([...owners],["shelf","left","island"]);
    assert.equal(pose(4.1).fridge.food.grip,1);
    assert.equal(pose(7.15).fridge.food.grip,1);
    assert.equal(pose(7.78).fridge.food.grip,0);
    assert.ok(expression(pose(7.54)).smile>expression(pose(0)).smile);
    assert.deepEqual(hands(pose(11.4)),hands(pose(0)));
    assert.equal(root.children[0].rotation.y,0);
    ticket.release();
  });
}

test("Busy hands, blocked carry or landing and missing parts fail before locking",()=>{
  const {room,occupied,root}=setup();
  for(const opts of [{busyHand:true},{leftBusy:true},
    {obstacles:[{x:.37,z:-.21,radius:.04}]},{obstacles:[{x:.30,z:-.411,radius:.02}]}]){
    assert.equal(room.reserve("leftovers","Dorian",opts),null);
    assert.equal(root.visible,false);
    assert.equal(occupied.size,0);
  }
  for(const remove of [s=>s.food,s=>s.food.children[0],s=>s.food.children[1],s=>s.counter,s=>s.counter.children[0]]){
    const s=setup();
    remove(s).removeFromParent();
    assert.equal(s.room.reserve("leftovers","Vesper"),null);
    assert.equal(s.occupied.size,0);
  }
});

test("A second local player cannot grab occupied stock or the landing spot",()=>{
  for(const key of ["leftovers","island","fridge"]){
    const busy=new Map([[key,"other"]]),{room}=setup(busy);
    assert.equal(room.reserve("leftovers","Dorian"),null);
    assert.deepEqual([...busy],[[key,"other"]]);
  }
});

test("Interrupt, replay and stale callbacks leave one jar and preserve the next reservation",()=>{
  for(const t of [1.4,4.1,4.45,5.7,7.1,7.78,10.2]){
    const {room,root,food,occupied}=setup(),other=setup(occupied);
    const first=room.reserve("leftovers","Vesper");
    first.draw(t);
    assert.equal(occupied.size,3);
    assert.equal(other.room.reserve("leftovers","Dorian"),null);
    assert.equal(other.room.reserve("fridge","Dorian"),null);
    first.release();
    assert.equal(occupied.size,0);
    assert.deepEqual(food.position.toArray(),jar.shelf);
    assert.equal(root.children[0].rotation.y,0);
    assert.equal(root.visible,false);
    const next=room.reserve("leftovers","Dorian");
    next.draw(8);
    first.draw(0);
    first.release();
    assert.equal(occupied.get("island"),next);
    assert.equal(root.visible,true);
    near(food.position.y,island.height);
    next.draw(0);
    assert.deepEqual(food.position.toArray(),jar.shelf);
    next.release();
  }
});
