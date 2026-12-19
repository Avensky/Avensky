import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { plateTake, plateState, griddle, plate } from "../previews/home-greetings/plate-motion.mjs";
import { pancake, skillet, panPoint } from "../previews/home-greetings/flip-motion.mjs";
import { plateRoom } from "../previews/home-greetings/plate-room.mjs";
import { sealRoom } from "../previews/home-greetings/seal-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(){
  const scene=new Scene(),locks=new Map(),room=plateRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Both plate transfers are in the audit and clamp at rest",()=>{
  assert.deepEqual(suite({plate:plateTake}).map(j=>j.label),
    ["Transfer to a plate · Vesper","Transfer to a plate · Dorian"]);
  assert.deepEqual(plateState(-1),plateState(0));
  assert.deepEqual(plateState(9),plateState(6.8));
});

test("The blade clears the plate rim and returns flat to the hob",()=>{
  for(let i=0;i<=680;i++){
    const {pan}=plateState(i/100);
    const [x,y]=panPoint(pan,griddle.edge,0);
    const [,low]=panPoint(pan,griddle.edge,-.015);
    assert.ok(low>=skillet.floor-.015-1e-8);
    if(x>=plate.x-plate.radius)assert.ok(low>plate.y+.002);
    if(!i || i===680)near(y,skillet.floor);
  }
});

test("One pancake bridges the griddle and plate, clears the blade and settles centred",()=>{
  const supports=[],{radius:r,half:h}=pancake;
  for(let i=3000;i<=4500;i++){
    const {cake,pan,support}=plateState(i/1000);
    if(supports.at(-1)!==support)supports.push(support);
    const frame={...cake,tilt:cake.angle};
    const [front,low]=panPoint(frame,r,-h),[back,y]=panPoint(frame,-r,-h);
    const [lip]=panPoint(pan,griddle.edge,0);
    assert.ok(low>=plate.y-1e-8);
    if(support!=="plate"){
      near(y,pan.y+(back-pan.x)*Math.tan(pan.tilt));
      near(cake.angle,pan.tilt);
      assert.ok(back<=lip+1e-8);
    }else assert.ok(back>=lip-1e-8);
    if(support!=="griddle"){
      near(low,plate.y);
      assert.ok(Math.abs(front-plate.x)<plate.radius-.01);
    }
    if(i>=3990){
      near(cake.x,plate.x);
      near(y,plate.y);
    }
  }
  assert.deepEqual(supports,["griddle","both","plate"]);
});

test("Drawing back never drags the pancake backwards near 3.79–3.82 s",()=>{
  let last=plateState(3).cake;
  for(let i=3001;i<=4100;i++){
    const {cake}=plateState(i/1000);
    assert.ok(cake.x>=last.x-1e-9,"backslide at "+i);
    assert.ok(Math.hypot(cake.x-last.x,cake.y-last.y)<.0006);
    last=cake;
  }
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("plate",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" holds both grips through transfer before a staggered release",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const owners=[],point=new Vector3();
    for(let i=0;i<=408;i++){
      const t=i/60,p=pose(t),q=p.plate;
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
    assert.ok(plateState(5.2).right.grip<plateState(5.2).left.grip);
    for(const right of [true,false])assert.deepEqual(hand(pose(6.8),right),hand(pose(0),right));
  });

  test(hero+" can scrub the same pancake from plate to blade",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero);
    for(const t of [6.8,3.48,3.82,4.01,0,3.57]){
      assert.ok(ticket.draw(t));
      const {cake}=plateState(t);
      assert.equal(root.getObjectsByProperty("name","pancake").length,1);
      near(item("pancake").position.x,cake.x);
      near(item("pancake").position.y,cake.y);
      near(item("pancake").rotation.z,cake.angle);
      near(item("plate").position.x,plate.x);
    }
    ticket.release();
    near(item("pancake").position.x,griddle.x);
    near(item("pancake").position.y,skillet.floor+pancake.half);
  });
}

test("Missing or contested cookware and busy hands never take partial claims",()=>{
  for(const key of ["island","hob","pan","plate","griddle","pancake","left grip","right grip"]){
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

test("Removing a grip, moving the plate or losing the pancake cancels playback",()=>{
  for(const key of ["right grip","plate","pancake"]){
    const {room,item,locks}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(3.27);
    if(key==="plate")item(key).position.x+=.08;
    else item(key).removeFromParent();
    assert.equal(ticket.draw(3.28),false);
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
});

test("Four headings reject blocked approaches at entry and during the slide",()=>{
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
  for(const t of [.2,1.66,3.1,3.48,3.79,3.82,4.05,5.12,5.81]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.reserve("Vesper"),null);
    locks.set("plate","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["plate","other"]]);
    near(item("pan").position.y,skillet.floor);
    near(item("pancake").position.x,griddle.x);
    locks.clear();
    const next=other.reserve("Vesper");
    ticket.release();
    assert.equal(locks.get("island"),next);
    next.release();
  }
});

test("A griddle claim lost while bridging aborts without duplicating a serving",()=>{
  const {room,root,item,locks}=setup(),ticket=room.reserve("Dorian");
  assert.ok(ticket.draw(3.65));
  locks.set("griddle","other");
  assert.equal(ticket.draw(3.68),false);
  assert.equal(root.visible,false);
  assert.deepEqual([...locks],[["griddle","other"]]);
  assert.equal(room.reserve("Vesper"),null);
  locks.clear();
  const next=room.reserve("Vesper");
  assert.ok(next);
  assert.equal(ticket.draw(4.06),false);
  near(item("pancake").position.x,griddle.x);
  assert.ok(next.draw(4.06));
  near(item("pancake").position.x,plate.x);
  assert.equal(root.getObjectsByProperty("name","pancake").length,1);
  next.release();
});
