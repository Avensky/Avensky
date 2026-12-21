import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { seasonState, seasonTake, dish, pepperGrain, strokes } from "../previews/home-greetings/season-motion.mjs";
import { seasonRoom } from "../previews/home-greetings/season-room.mjs";
import { batterRoom } from "../previews/home-greetings/batter-room.mjs";
import { boardTop } from "../previews/home-greetings/produce-motion.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(),room=seasonRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Season a dish registers both audit jobs and clamps playback",()=>{
  assert.deepEqual(suite({season:seasonTake}).map(j=>j.label),
    ["Season a dish · Vesper","Season a dish · Dorian"]);
  assert.deepEqual(seasonState(-1),seasonState(0));
  assert.deepEqual(seasonState(11),seasonState(10));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("season",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" keeps the wrists forward at the two former torso overlap frames",()=>{
    assert.ok(hand(pose(179/60),false).wrist[0]>.36);
    assert.ok(hand(pose(207/60),true).wrist[0]>.35);
  });

  test(hero+" lifts with the left, counter-rotates only in both grips and sets down before release",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const mill=item("mill"),cap=item("cap"),bounds=new Box3(),owners=[];
    const plate=item("dish").position.clone(),at=new Vector3();
    let last,turns=0,previous=0;
    for(let i=0;i<=600;i++){
      const t=i/60,p=pose(t),q=p.season,{left,right}=q;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      assert.ok(item("dish").position.equals(plate));
      mill.getWorldPosition(at);
      near(at.x,left.x*sign);
      near(at.z,left.z*sign);
      if(last)assert.ok(last.distanceTo(at)<.008);
      last=at.clone();
      near(cap.position.x,mill.position.x);
      near(cap.position.z,mill.position.z);
      near(cap.position.y-mill.position.y,.13);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="left")assert.equal(left.grip,1);
      else near(q.base,boardTop);
      if(i%6===0)near(bounds.setFromObject(mill,true).min.y,q.base);
      if(Math.hypot(left.x-dish.x,left.z)<dish.radius+.037)assert.ok(q.base>boardTop+.054);
      if(right.grip>0)assert.equal(left.grip,1);
      const delta=cap.rotation.y-mill.rotation.y+.14;
      if(delta>1e-6){
        assert.equal(right.grip,1);
        assert.equal(left.grip,1);
        if(previous<=1e-6)turns++;
      }else near(delta,0);
      previous=delta;
      for(const [isRight,target] of [[true,right],[false,left]]){
        if(target.grip!==1)continue;
        const key=hand(p,isRight),[x,y,z]=key.palm;
        assert.equal(key.wrap,1);
        near(Math.hypot(x-target.x,z-target.z),role?.06074:isRight?.06622:.067585);
        near(y,target.y);
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
    }
    assert.equal(turns,3);
    assert.deepEqual(owners,["board","left","board"]);
    for(const right of [false,true])assert.deepEqual(hand(pose(0),right),hand(pose(10),right));
    ticket.release();
  });
}

test("Each grain drops on a forward stroke, lands in soup and stays there across replay",()=>{
  const {room,root}=setup(),ticket=room.reserve("Vesper"),grains=root.getObjectsByProperty("name","pepper");
  assert.equal(grains.length,36);
  for(const [index,grain] of grains.entries()){
    const t=strokes[Math.floor(index/12)]+.05+.022*(index%12);
    assert.ok(seasonState(t+.01).twist>seasonState(t).twist);
    assert.equal(pepperGrain(t-.001,index),null);
    const start=pepperGrain(t,index),mid=pepperGrain(t+.08,index),end=pepperGrain(t+.2,index);
    near(start.y,seasonState(t).base);
    assert.ok(start.y>mid.y && mid.y>end.y);
    assert.ok(end.landed);
    near(end.y,dish.top);
    assert.ok(Math.hypot(end.x-dish.x,end.z)<.115);
    ticket.draw(10);
    near(grain.position.x,end.x);
    near(grain.position.z,end.z);
  }
  for(const [t,n] of [[3.5,0],[4.2,12],[5.1,24],[6,36],[4.2,12],[10,36]]){
    ticket.draw(t);
    assert.equal(grains.filter(g=>g.visible).length,n);
  }
  ticket.release();
  assert.ok(grains.every(g=>!g.visible));
});

test("Missing, occupied or displaced prep items and busy hands deny or cancel seasoning",()=>{
  for(const key of ["board","island","mill","dish","peppercorns"]){
    const {room,locks}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
  }
  for(const key of ["mill","cap","dish","soup","spindle"]){
    const {room,locks,item}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(4);
    item(key).position.x+=.1;
    assert.equal(ticket.draw(4.1),false);
    item(key).removeFromParent();
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Dorian",{[key]:true}),null);
});

test("A late obstacle blocks the island at four headings",()=>{
  for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,room,locks,root}=setup(),obstacles=[];
    scene.rotation.y=yaw;
    const ticket=room.reserve("Vesper",{obstacles});
    ticket.draw(4.2);
    const world=root.localToWorld(new Vector3(.35,.98,-.441));
    const {x,z}=root.worldToLocal(world);
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(4.3),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Interrupted grinding cannot reclaim the island or overwrite another user's mill",()=>{
  const {room,locks,item}=setup(),other=setup(locks),mix=batterRoom(new Scene(),locks);
  for(const t of [1.4,2.2,3.48,4.66,5.25,6.1,7,8.4]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.room.reserve("Vesper"),null);
    assert.equal(mix.reserve("Vesper"),null);
    locks.set("mill","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["mill","other"]]);
    near(item("mill").position.z,-.25);
    locks.delete("mill");
    const next=other.room.reserve("Vesper");
    assert.ok(next.draw(4.4));
    ticket.release();
    assert.equal(ticket.draw(t),false);
    assert.equal(locks.get("mill"),next);
    next.release();
  }
});
