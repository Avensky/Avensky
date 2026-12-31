import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { flipTake, flipState, pancake, skillet } from "../previews/home-greetings/flip-motion.mjs";
import { flipRoom } from "../previews/home-greetings/flip-room.mjs";
import { sealRoom } from "../previews/home-greetings/seal-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(){
  const scene=new Scene(),locks=new Map(),room=flipRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Both cooks are audited and playback clamps to one flip",()=>{
  assert.deepEqual(suite({flip:flipTake}).map(j=>j.label),
    ["Flip a pancake · Vesper","Flip a pancake · Dorian"]);
  assert.deepEqual(flipState(-2),flipState(0));
  assert.deepEqual(flipState(10),flipState(6.8));
  assert.equal(flipState(0).cake.angle,0);
  near(flipState(6.8).cake.angle,Math.PI);
});

test("The pancake follows gravity and clears the moving floor and tapered rim",()=>{
  const {radius,half,launch,land}=pancake;
  for(let i=0;i<=340;i++){
    const t=launch+i/1000,{pan,cake}=flipState(t);
    const c=Math.cos(pan.tilt),s=Math.sin(pan.tilt),a=cake.angle-pan.tilt;
    const dx=cake.x-pan.x,dy=cake.y-pan.y;
    const low=dy*c-dx*s-radius*Math.abs(Math.sin(a))-half*Math.abs(Math.cos(a));
    const extent=Math.abs(dx*c+dy*s)+Math.hypot(radius,half);
    assert.ok(low>=-1e-8);
    if(low<.028)assert.ok(extent<=.111+low*1.1,"rim at "+t);
    if(i===0||i===340)near(low,0);
    else{
      const before=flipState(t-.001).cake,after=flipState(t+.001).cake;
      near((after.y-2*cake.y+before.y)*1e6,-9.81);
      near(after.x+before.x,2*cake.x);
      near(after.angle+before.angle,2*cake.angle);
    }
  }
  near(flipState(land).cake.x,flipState(land).pan.x);
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("flip",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" holds both grips through tilt and catch before a staggered release",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const owners=[],point=new Vector3();
    for(let i=0;i<=408;i++){
      const t=i/60,p=pose(t),q=p.flip;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="both"){
        for(const side of ["left","right"]){
          const key=hand(p,side==="right");
          assert.equal(q[side].grip,1);
          assert.equal(key.wrap,1);
          item(side+" grip").getWorldPosition(point);
          point.x*=sign;
          point.z*=sign;
          const delta=new Vector3(...key.palm).sub(point);
          near(delta.length(),role?.06074:side==="right"?.06622:.067585);
          near(delta.y*Math.cos(q.pan.tilt)-delta.x*Math.sin(q.pan.tilt),0);
        }
      }else{
        near(q.pan.y,skillet.floor);
        near(q.pan.tilt,0);
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(n=>n>=0&&n<=1));
    }
    assert.deepEqual(owners,["hob","both","hob"]);
    assert.ok(flipState(5.2).right.grip<flipState(5.2).left.grip);
    for(const right of [true,false])assert.deepEqual(hand(pose(6.8),right),hand(pose(0),right));
  });

  test(hero+" can rewind from a browned pancake to batter without duplication",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero);
    for(const t of [6.8,2.93,3.27,3.44,0,3.1,3.62]){
      assert.ok(ticket.draw(t));
      assert.equal(root.getObjectsByProperty("name","pancake").length,1);
      const gold=item("golden side").getWorldPosition(new Vector3());
      const batter=item("batter").getWorldPosition(new Vector3());
      if(t<=3.1)assert.ok(gold.y<batter.y);
      if(t>=3.44)assert.ok(gold.y>batter.y);
      near(item("pancake").position.y,flipState(t).cake.y);
      near(item("pan").rotation.z,flipState(t).pan.tilt);
    }
    ticket.release();
    near(item("pancake").rotation.z,0);
    near(item("pan").position.y,skillet.floor);
  });
}

test("The forward dip stays inside Dorian's fitted two-hand envelope",()=>{
  // A deeper dip with the pan 42 mm forward lost the grip at 2.90 s.
  const {pan}=flipState(2.9);
  assert.ok(pan.x<=.436);
  assert.ok(pan.y>=skillet.floor+.056);
  assert.ok(partnerPose("flip",2.9,0).gap<=.005);
});

test("Missing or contested cookware and busy hands never take partial claims",()=>{
  for(const key of ["island","hob","pan","pancake","left grip","right grip"]){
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

test("Removing a grip, displacing the hob or losing the airborne pancake cancels playback",()=>{
  for(const key of ["right grip","hob","pancake"]){
    const {room,item,locks}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(3.27);
    if(key==="hob")item(key).position.x+=.08;
    else item(key).removeFromParent();
    assert.equal(ticket.draw(3.28),false);
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
});

test("Four headings reject blocked approaches at entry and during the toss",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {scene,root,room,locks}=setup(),obstacles=[];
    scene.rotation.y=angle;
    const ticket=room.reserve("Vesper",{obstacles});
    ticket.draw(3.18);
    const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(.35,.97,.438)));
    obstacles.push({x,z,radius:.012});
    assert.equal(ticket.draw(3.21),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Dorian",{obstacles}),null);
  }
});

test("Lost ownership resets the pan without releasing a competing station claim",()=>{
  const {room,locks,item}=setup(),other=sealRoom(new Scene(),locks);
  for(const t of [.2,1.66,2.9,3.27,3.44,5.12,5.81]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.reserve("Vesper"),null);
    locks.set("pan","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["pan","other"]]);
    near(item("pan").position.y,skillet.floor);
    near(item("pancake").rotation.z,0);
    locks.clear();
    const next=other.reserve("Vesper");
    ticket.release();
    assert.equal(locks.get("island"),next);
    next.release();
  }
});
