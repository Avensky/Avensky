import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { microwave, reheatTake, reheatState, reheatPoint } from "../previews/home-greetings/reheat-motion.mjs";
import { reheatRoom } from "../previews/home-greetings/reheat-room.mjs";
import { ovenRoom } from "../previews/home-greetings/oven-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(),room=reheatRoom(scene,locks),root=scene.children[0];
  return {room,locks,root,scene,item:name=>root.getObjectByName(name)};
}

test("Both fitted heroes are covered by audit, and the timer is deterministic",()=>{
  assert.deepEqual(suite({reheat:reheatTake}).map(r=>r.label),
    ["Reheat a meal · Vesper","Reheat a meal · Dorian"]);
  assert.deepEqual(reheatState(-5),reheatState(0));
  assert.deepEqual(reheatState(20),reheatState(8));
  let last=0,heatFrames=0;
  for(let i=0;i<=480;i++){
    const q=reheatState(i/60);
    assert.ok(q.progress>=last);last=q.progress;
    assert.equal(q.doorClosed,true);
    assert.equal(q.warm,i/60>=6.64);
    if(q.heating){heatFrames++;assert.ok(q.selected && q.seconds>0 && q.seconds<=30);}
    if(i/60<1.48)assert.equal(q.seconds,0);
    if(i/60>=6.64)assert.equal(q.seconds,0);
    assert.ok(q.timerPress===0 || q.startPress===0);
  }
  assert.equal(heatFrames,233);
});

test("Timer bars display 00, 30 and 01 as separate readable digits",()=>{
  const {room,root}=setup(),ticket=room.reserve("Dorian");
  const digits=root.getObjectsByProperty("name","timer digit");
  assert.equal(digits.length,14);
  for(const [t,expected] of [[0,[[0,1,2,3,4,5],[0,1,2,3,4,5]]],
      [1.48,[[0,1,2,3,6],[0,1,2,3,4,5]]],[6.59,[[0,1,2,3,4,5],[1,2]]],[8,[[0,1,2,3,4,5],[0,1,2,3,4,5]]]]){
    assert.ok(ticket.draw(t));
    for(let i=0;i<2;i++)for(let j=0;j<7;j++){
      const bar=digits[i*7+j],on=expected[i].includes(j),{height,depth}=bar.geometry.parameters;
      assert.equal(bar.material.emissiveIntensity,on?1.8:0);
      assert.equal(bar.material.color.getHex(),on?0x478b70:0x151d1d);
      assert.equal(height<depth,[0,3,6].includes(j));
    }
  }
});

test("A single supported plate rotates only while the closed microwave runs",()=>{
  const {room,root,item}=setup(),ticket=room.reserve("Dorian");
  const lamp=item("interior light"),pane=item("window"),pos=pane.position.clone(),rot=pane.quaternion.clone();
  let spin=0;
  for(let i=0;i<=480;i++){
    const t=i/60,q=reheatState(t);
    assert.ok(ticket.draw(t));
    root.updateMatrixWorld(true);
    close(item("time button").position.x,microwave.face+.006+microwave.travel*q.timerPress);
    close(item("start button").position.x,microwave.face+.006+microwave.travel*q.startPress);
    close(item("turntable").rotation.y,q.rotation);
    assert.equal(pane.position.equals(pos),true);
    assert.equal(pane.quaternion.equals(rot),true);
    assert.equal(lamp.material.emissiveIntensity,q.heating?2.1:.04);
    if(!q.heating && !q.warm)assert.equal(spin,q.rotation);
    spin=q.rotation;
    const plate=new Box3().setFromObject(item("meal plate"),true);
    const turn=new Box3().setFromObject(item("glass plate"),true);
    close(plate.min.y,turn.max.y);
    assert.ok(plate.min.x>microwave.front && plate.max.x<microwave.front+microwave.depth-.03);
    assert.ok(turn.min.x>microwave.front && turn.max.x<microwave.front+microwave.depth-.03);
    assert.equal(root.getObjectsByProperty("name","meal plate").length,1);
    assert.equal(root.getObjectsByProperty("name","meal").length,1);
  }
  for(const t of [0,6.8,2.8,1.5,0,8]){
    assert.ok(ticket.draw(t));
    close(item("turntable").rotation.y,reheatState(t).rotation);
    assert.equal(item("protein").material.color.getHex(),reheatState(t).warm?0xc57d48:0xb26735);
  }
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
  test(hero+" selects the timer, presses Start and returns both hands to rest",()=>{
    for(let i=0;i<=480;i++){
      const t=i/60,p=partnerPose("reheat",t,role),q=p.reheat;
      const key=hand(p,true);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.equal(key.extend,reheatPoint(t));
      assert.equal(hand(p,false).extend,0);
      assert.equal(key.wrap,0);
      if(q.timerPress===1 || q.startPress===1){
        const b=q.timerPress===1?microwave.timer:microwave.start;
        assert.ok(key.extend>.99 && key.curl>.5);
        assert.ok(Math.abs(key.palm[1]-b.y)<.01);
        assert.ok(Math.abs(key.palm[2]-b.z)<.02);
        assert.ok(key.palm[0]<microwave.face-.09 && key.palm[0]>microwave.face-.14);
      }
      assert.ok(Object.values(expression(p)).every(n=>n>=0&&n<=1));
    }
    for(const right of [true,false])assert.deepEqual(hand(partnerPose("reheat",8,role),right),
      hand(partnerPose("reheat",0,role),right));
  });
}

test("Missing items, contested controls, occupied hands and an open or unplugged microwave decline the reservation",()=>{
  for(const key of ["microwave","time button","start button","window","door","turntable","meal plate","meal","island"]){
    const {room,item,locks}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).visible=false;
    assert.equal(room.reserve("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const option of [{leftBusy:true},{rightBusy:true},{doorClosed:false},{powerAvailable:false}]){
    assert.equal(setup().room.reserve("Dorian",option),null);
  }
});

test("New blockers deny the attempt at every room heading",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2])for(const point of [[.37,.438],[.815,.2]]){
    const {room,scene,root,locks}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Vesper",{obstacles});
    assert.ok(ticket.draw(3.55));
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(point[0],1,point[1])));
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(3.57),false);
    assert.equal(root.visible,false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("A door opening, power loss, displaced plate or missing meal cancels heating",()=>{
  for(const fault of ["door","power","plate","meal"]){
    const {room,root,item,locks}=setup(),options={doorClosed:true,powerAvailable:true};
    const ticket=room.reserve("Dorian",options);
    assert.ok(ticket.draw(4.1));
    if(fault==="door")options.doorClosed=false;
    if(fault==="power")options.powerAvailable=false;
    if(fault==="plate")item("meal plate").position.x+=.08;
    if(fault==="meal")item("meal").removeFromParent();
    assert.equal(ticket.draw(4.2),false);
    assert.equal(root.visible,false);
    assert.equal(item("interior light").material.emissiveIntensity,.04);
    assert.equal(item("turntable").rotation.y,0);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",options),null);
  }
  const {room,item}=setup(),ticket=room.reserve("Dorian");
  ticket.draw(4);
  item("window").rotation.y=.2;
  assert.equal(ticket.draw(4.1),false);
});

test("Lost claims rewind the meal without duplicating or clearing another owner's reservation",()=>{
  const {room,scene,root,item,locks}=setup(),other=ovenRoom(scene,locks);
  for(const t of [1.5,2.8,4.3,6.65,8]){
    const ticket=room.reserve("Vesper");
    assert.ok(ticket.draw(t));
    assert.equal(other.reserve("Dorian"),null);
    locks.set("meal","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["meal","other"]]);
    assert.equal(root.visible,false);
    assert.equal(item("turntable").rotation.y,0);
    assert.equal(root.getObjectsByProperty("name","meal").length,1);
    locks.clear();
    const next=other.reserve("Dorian");
    assert.ok(next.draw(2));
    ticket.release();
    assert.equal(ticket.draw(0),false);
    assert.equal(locks.get("oven"),next);
    next.release();
    assert.equal(locks.size,0);
  }
});
