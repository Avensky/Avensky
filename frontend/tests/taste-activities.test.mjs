import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { tasteTake, tasteState, tasteView, tasteDuration, spoonDock, spoonLength } from "../previews/home-greetings/taste-motion.mjs";
import { seasonRoom } from "../previews/home-greetings/season-room.mjs";
import { seasonState } from "../previews/home-greetings/season-motion.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(),room=seasonRoom(scene,locks,true),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Taste and adjust audits both fitted takes and clamps sample playback",()=>{
  assert.deepEqual(suite({taste:tasteTake}).map(j=>j.label),
    ["Taste and adjust · Vesper","Taste and adjust · Dorian"]);
  assert.deepEqual(tasteState(-5,0),tasteState(0,0));
  assert.deepEqual(tasteState(40,1),tasteState(tasteDuration,1));
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("taste",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" holds one spoon clear of the palm and keeps the spoon tip at the lips during tasting",()=>{
    const {room,root,item}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const spoon=item("spoon"),owners=[],at=new Vector3();
    const lip=role?[.10145,1.5014,0]:[.1412,1.6014,0];
    let previous;
    for(let i=0;i<504;i++){
      const t=i/60,p=pose(t),q=p.taste;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      spoon.localToWorld(at.set(0,spoonLength,0));
      near(at.x,q.tip[0]*sign);
      near(at.y,q.tip[1]);
      near(at.z,q.tip[2]*sign);
      if(previous)assert.ok(at.distanceTo(previous)<.016);
      previous=at.clone();
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="right"){
        assert.equal(q.grip,1);
        const key=hand(p,true);
        assert.equal(key.hook,1);
        // The old uncorrected grip ran the shaft through the curled fingers.
        const delta=new Vector3(...q.center).sub(new Vector3(...key.palm));
        near(delta.dot(new Vector3(...key.along)),.039+(role?.0175:.0125));
        near(delta.dot(new Vector3(...key.normal)),.035+(role?.02575:.0225));
      }else assert.deepEqual(q.center,spoonDock);
      if(t>=3.56 && t<=4.14)q.tip.forEach((v,j)=>near(v,lip[j]));
      if(q.sample>0 && q.sample<1)assert.equal(q.sip,1);
      assert.equal(item("sample").visible,q.sample>0);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(v=>v>=0 && v<=1));
    }
    assert.deepEqual(owners,["rest","right","rest"]);
  });

  test(hero+" releases the spoon before lifting the mill and finishes at rest",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero);
    const grains=root.getObjectsByProperty("name","pepper");
    for(const right of [true,false]){
      const initial=hand(pose(0),right);
      assert.deepEqual(hand(pose(tasteDuration-.001),right),initial);
      assert.deepEqual(hand(pose(tasteDuration),right),initial);
      assert.deepEqual(hand(pose(tasteTake.duration),right),initial);
    }
    for(let i=0;i<=600;i++){
      const t=tasteDuration+i/60;
      assert.ok(ticket.draw(t));
      assert.equal(item("sample").visible,false);
      assert.deepEqual(item("spoon").position.toArray(),spoonDock);
      near(item("mill").position.y,seasonState(i/60).left.y);
      if(i<210)assert.ok(grains.every(g=>!g.visible));
    }
    assert.equal(grains.filter(g=>g.visible).length,36);
    ticket.draw(3.7);
    assert.ok(grains.every(g=>!g.visible));
    assert.equal(root.getObjectsByProperty("name","sample").length,1);
    assert.ok(item("sample").visible);
    assert.ok(item("sample").scale.z<.005);
    ticket.release();
  });
}

test("Hands camera follows both heights and crosses the handoff without a cut",()=>{
  for(const side of [-1,1]){
    let prior=tasteView(0,side);
    for(let i=1;i<=1104;i++){
      const view=tasteView(i/60,side);
      assert.ok(view.every((v,j)=>Math.abs(v-prior[j])<.009));
      prior=view;
    }
    assert.ok(Math.abs(tasteView(3.8,side)[1]-(side===1?1.6014:1.5014))<.04);
    near(tasteView(12,side)[0],.414*side);
  }
});

test("A busy hand, missing sample or occupied utensil prevents partial reservation",()=>{
  for(const key of ["island","dish","mill","spoon","spoon rest","sample"]){
    const {room,item,locks}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).visible=false;
    assert.equal(room.reserve("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Vesper",{[key]:true}),null);
});

test("Sample loss before tasting, missing stem and displaced rest cancel the whole take",()=>{
  for(const loss of ["sample","stem","rest"]){
    const {room,locks,item,root}=setup(),ticket=room.reserve("Dorian");
    ticket.draw(2.51);
    if(loss==="sample")item("sample").visible=false;
    if(loss==="stem")item("stem").removeFromParent();
    if(loss==="rest")item("spoon rest").position.x+=.09;
    assert.equal(ticket.draw(2.53),false);
    assert.equal(locks.size,0);
    assert.equal(root.visible,false);
  }
});

test("Four headings reject a blocked approach and recover if the route closes mid-taste",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,root,room,locks}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Vesper",{obstacles});
    ticket.draw(3.8);
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(.35,.97,.438)));
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(3.83),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Interrupted transfer resets sample and pepper without stealing another user's claim",()=>{
  const {room,locks,item}=setup(),other=seasonRoom(new Scene(),locks);
  for(const time of [1.36,2.83,3.87,5.18,7.19,8.4,12.26,17]){
    const ticket=room.reserve("Vesper");
    ticket.draw(time);
    assert.equal(other.reserve("Dorian"),null);
    locks.set("spoon","other");
    assert.equal(ticket.draw(time+.01),false);
    assert.deepEqual([...locks],[["spoon","other"]]);
    assert.deepEqual(item("spoon").position.toArray(),spoonDock);
    assert.equal(item("sample").scale.z,.005);
    locks.clear();
    const next=other.reserve("Dorian");
    assert.ok(next.draw(3.4));
    ticket.release();
    assert.equal(locks.get("mill"),next);
    next.release();
  }
});

test("Vesper samples at the lip edge without shifting the rigid spoon or Dorian's serving",()=>{
  const {room,item}=setup();
  for(const hero of ["Dorian","Vesper","Dorian"]){
    const ticket=room.reserve(hero);
    assert.ok(ticket.draw(3.57));
    near(item("sample").position.y,spoonLength-(hero==="Vesper"?.01615:.018));
    near(item("spoon bowl").position.y,spoonLength-.02);
    assert.ok(ticket.draw(4.14));
    assert.equal(item("sample").visible,false);
    ticket.release();
  }
});
