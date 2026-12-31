import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { sealTake, sealState, canister } from "../previews/home-greetings/seal-motion.mjs";
import { sealRoom } from "../previews/home-greetings/seal-room.mjs";
import { seasonRoom } from "../previews/home-greetings/season-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(){
  const scene=new Scene(),locks=new Map(),room=sealRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Both cooks are audited and only the second stroke locks the pump",()=>{
  assert.deepEqual(suite({seal:sealTake}).map(j=>j.label),
    ["Seal a container · Vesper","Seal a container · Dorian"]);
  assert.deepEqual(sealState(-2),sealState(0));
  assert.deepEqual(sealState(9),sealState(6));
  assert.deepEqual([2,2.5,2.95,3.5,6].map(t=>sealState(t).press),[0,1,0,1,1]);
  assert.deepEqual([2,2.5,2.95,3.5,6].map(t=>sealState(t).locked),[false,false,false,true,true]);
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("seal",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" braces before pressing and keeps the palm heel aligned with the moving pump",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const pump=item("pump"),point=new Vector3();
    let previous;
    for(let i=0;i<=360;i++){
      const t=i/60,p=pose(t),q=p.seal,key=hand(p,true);
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      pump.localToWorld(point.set(0,.0175,0));
      near(point.y,q.height);
      near(point.x,canister.x*sign);
      near(point.z,canister.z*sign);
      if(q.contact){
        assert.equal(q.left.grip,1);
        assert.equal(hand(p,false).wrap,1);
        assert.equal(key.wrap,0);
        // The thumb penetrated the pump when both rigs used the same palm frame.
        near(key.palm[1]-point.y,role?.02956:.0364);
        near(key.palm[0]-.018,point.x*sign);
        near(key.palm[2]+.015,point.z*sign);
        assert.ok(key.normal[1]<-.87);
      }
      if(previous)assert.ok(new Vector3(...key.palm).distanceTo(previous)<.024);
      previous=new Vector3(...key.palm);
      assert.equal(item("indicator").material.color.getHex(),t>=3.5?0x26ae75:0xd47542);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(n=>n>=0&&n<=1));
    }
    for(const right of [true,false])assert.deepEqual(hand(pose(6),right),hand(pose(0),right));
  });

  test(hero+" can scrub across the latch and release without a stuck indicator",()=>{
    const {room,item,root,locks}=setup(),ticket=room.reserve(hero);
    for(const t of [5.6,2.48,3.84,0,2.7,6]){
      assert.ok(ticket.draw(t));
      near(item("pump").position.y+.0175,sealState(t).height);
      assert.equal(item("indicator").material.color.getHex(),t>=3.5?0x26ae75:0xd47542);
    }
    ticket.release();
    assert.equal(locks.size,0);
    assert.equal(root.visible,false);
    near(item("pump").position.y+.0175,canister.top+canister.travel);
    assert.equal(item("indicator").material.color.getHex(),0xd47542);
  });
}

test("Missing or contested parts and busy hands never take a partial claim",()=>{
  for(const key of ["island","board","container","brace","lid","pump"]){
    const {room,locks,item}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Vesper"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).visible=false;
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Vesper",{[key]:true}),null);
});

test("Missing handle or a shifted lid interrupts contact before drawing another frame",()=>{
  for(const key of ["brace","pump","lid"]){
    const {room,item,locks}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(2.35);
    if(key==="brace")item(key).removeFromParent();
    else item(key).position.x+=.08;
    assert.equal(ticket.draw(2.36),false);
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
});

test("Blocked approaches at four headings stop both entry and pumping",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,root,room,locks}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Dorian",{obstacles});
    ticket.draw(2.4);
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(.35,.97,.438)));
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(2.42),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Vesper",{obstacles}),null);
  }
});

test("Loss of ownership before, during and after sealing leaves the other cook's claim intact",()=>{
  const {room,locks}=setup(),other=seasonRoom(new Scene(),locks);
  for(const t of [.2,1.42,2.28,2.95,3.45,3.62,4.96,5.85]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.reserve("Vesper"),null);
    locks.set("pump","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["pump","other"]]);
    locks.clear();
    const next=other.reserve("Vesper");
    ticket.release();
    assert.equal(locks.get("island"),next);
    next.release();
  }
});
