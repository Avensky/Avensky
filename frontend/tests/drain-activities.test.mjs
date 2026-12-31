import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { drainTake, drainState, drainDrop, strainer } from "../previews/home-greetings/drain-motion.mjs";
import { drainRoom } from "../previews/home-greetings/drain-room.mjs";
import { sealRoom } from "../previews/home-greetings/seal-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+" differs from "+y);
function setup(){
  const scene=new Scene(),locks=new Map(),room=drainRoom(scene,locks),root=scene.children[0];
  return {scene,room,root,locks,item:name=>root.getObjectByName(name)};
}

test("Both cooks have one reversible drain take with clamped endpoints",()=>{
  assert.deepEqual(suite({drain:drainTake}).map(j=>j.label),
    ["Drain a pot · Vesper","Drain a pot · Dorian"]);
  assert.deepEqual(drainState(-2),drainState(0));
  assert.deepEqual(drainState(10),drainState(8));
});

test("The vessel clears the rack before tilting and seats level before either hand opens",()=>{
  const floor=strainer.y+strainer.bottom;
  for(let i=0;i<=480;i++){
    const q=drainState(i/60),a=q.pan.tilt;
    const clearance=q.pan.y+Math.min(strainer.bottom*Math.cos(a),strainer.top*Math.cos(a))
      -.131*Math.abs(Math.sin(a))-floor;
    assert.ok(clearance>=-1e-9);
    if(q.tip>0)assert.ok(clearance>.08 && q.lift===1);
    if(q.left.grip<1 || q.right.grip<1)near(clearance,0);
  }
});

test("Water falls under gravity from the moving lip, between rails, without a second pour",()=>{
  let landed=0;
  for(let i=0;i<=480;i++){
    const t=i/60,start=drainDrop(t,0);
    if(t<=3.02 || t>=4.72){assert.equal(start,null);continue;}
    assert.ok(drainState(t).tip>.17);
    for(let j=1;j<=36;j++){
      const age=j/120,d=drainDrop(t+age,age);
      near(d.y,start.y-.36*age-4.905*age**2);
      assert.ok(d.x-d.radius>.301 && d.x+d.radius<.68);
      assert.ok(d.radius<.068-.01);
      if(d.y<strainer.basin){landed++;break;}
      assert.ok(j<36);
    }
  }
  assert.equal(landed,102);
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const pose=t=>partnerPose("drain",t,role);
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);

  test(hero+" holds both grips through lift and drain before a staggered release",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero),sign=role?-1:1;
    const owners=[],point=new Vector3();
    for(let i=0;i<=480;i++){
      const t=i/60,p=pose(t),q=p.drain;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      if(q.owner==="both"){
        for(const side of ["left","right"]){
          const key=hand(p,side==="right");
          assert.equal(q[side].grip,1);
          assert.equal(key.wrap,1);
          item(side+" grip").getWorldPosition(point);
          near(item(side+" grip").rotation.z,q.gripFrame.tilt);
          point.x*=sign;
          point.z*=sign;
          const delta=new Vector3(...key.palm).sub(point);
          near(delta.length(),role?.06074:side==="right"?.06622:.067585);
          near(delta.y*Math.cos(q.gripFrame.tilt)-delta.x*Math.sin(q.gripFrame.tilt),0);
        }
      }else{
        near(q.pan.y,strainer.y);
        near(q.pan.tilt,0);
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(n=>n>=0&&n<=1));
    }
    assert.deepEqual(owners,["rack","both","rack"]);
    assert.ok(drainState(6.56).right.grip<drainState(6.56).left.grip);
    for(const right of [true,false])assert.deepEqual(hand(pose(8),right),hand(pose(0),right));
  });

  test(hero+" rewinds without duplicating water or keeping a suspended pot",()=>{
    const {room,item,root}=setup(),ticket=room.reserve(hero);
    const flowing=()=>item("water").children.some(m=>m.visible);
    for(const t of [8,3.8,5.1,0,4.7,3.8]){
      assert.ok(ticket.draw(t));
      assert.equal(root.getObjectsByProperty("name","pot").length,1);
      assert.equal(flowing(),t===3.8 || t===4.7);
      near(item("pot").rotation.z,drainState(t).pan.tilt);
    }
    ticket.release();
    assert.equal(flowing(),false);
    near(item("pot").position.y,strainer.y);
    near(item("pot").rotation.z,0);
  });
}

test("Pivoting handles limit the wrist turn at the previous full-tilt flags",()=>{
  for(const t of [4.133333,4.283333,4.633333]){
    const {pan,gripFrame}=drainState(t);
    assert.ok(pan.tilt < -1.2);
    assert.ok(gripFrame.tilt > -.74 && gripFrame.tilt < -.5);
    near(gripFrame.x,pan.x);
    near(gripFrame.y,pan.y);
  }
});

test("Missing or contested cookware and busy hands never take partial claims",()=>{
  for(const key of ["island","sink","rack","pot","strainer","water","left grip","right grip"]){
    const {room,locks,item}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Vesper"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(({island:"counter",sink:"basin"})[key]??key).visible=false;
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Vesper",{[key]:true}),null);
});

test("Removing a grip, moving the rack or losing the lid cancels playback",()=>{
  for(const key of ["right grip","rack","strainer"]){
    const {room,item,locks}=setup(),ticket=room.reserve("Vesper");
    ticket.draw(3.27);
    if(key==="rack")item(key).position.x+=.08;
    else item(key).removeFromParent();
    assert.equal(ticket.draw(3.28),false);
    assert.equal(room.reserve("Dorian"),null);
    assert.equal(locks.size,0);
  }
});

test("Four headings reject blocked approaches at entry and during the pour",()=>{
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

test("Lost ownership resets the pot without releasing a competing station claim",()=>{
  const {room,locks,item}=setup(),other=sealRoom(new Scene(),locks);
  for(const t of [.2,1.66,2.9,3.27,4.63,5.12,5.81,6.6,7.22]){
    const ticket=room.reserve("Dorian");
    ticket.draw(t);
    assert.equal(other.reserve("Vesper"),null);
    locks.set("pot","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["pot","other"]]);
    near(item("pot").position.y,strainer.y);
    near(item("pot").rotation.z,0);
    locks.clear();
    const next=other.reserve("Vesper");
    ticket.release();
    assert.equal(locks.get("island"),next);
    next.release();
  }
});
