import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { ovenTake, ovenCheckTake, ovenGeometry, ovenState } from "../previews/home-greetings/oven-motion.mjs";
import { ovenRoom } from "../previews/home-greetings/oven-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
const bounds=mesh=>new Box3().setFromObject(mesh);
function setup(check=false,locks=new Map()){
  const scene=new Scene(),room=ovenRoom(scene,locks,check),root=scene.children[0];
  return {room,locks,scene,root,item:name=>root.getObjectByName(name)};
}

test("The audit includes both cooks for loading and inspecting",()=>{
  assert.deepEqual(suite({oven:ovenTake,ovenCheck:ovenCheckTake}).map(j=>j.label),
    ["Slide a dish into oven · Vesper","Slide a dish into oven · Dorian",
      "Check oven · Vesper","Check oven · Dorian"]);
  assert.deepEqual(ovenState(-1),ovenState(0));
  assert.deepEqual(ovenState(20),ovenState(6));
});

test("Rack stays on its runners, the dish clears the cavity and the lamp waits for closure",()=>{
  const {room,item,root}=setup(),ticket=room.reserve("Dorian");
  const rails=root.getObjectsByProperty("name","rail"),runners=root.getObjectsByProperty("name","runner");
  const walls=root.getObjectsByProperty("name","shell");
  const {open,closed}=ovenGeometry;
  let x=open;
  for(let i=0;i<=360;i++){
    const t=i/60,q=ovenState(t);
    assert.ok(ticket.draw(t));
    root.updateMatrixWorld(true);
    const dish=bounds(item("dish")),rack=bounds(item("rack"));
    assert.ok(q.x>=x && q.x-x<.0042);
    x=q.x;
    near(rack.max.y,dish.min.y);
    assert.ok(dish.min.x>rack.min.x && dish.max.x<rack.max.x);
    assert.ok(rack.max.x<bounds(item("back")).min.x);
    assert.ok(dish.max.y<bounds(item("roof")).min.y);
    assert.ok(rack.min.z>bounds(walls[0]).max.z && rack.max.z<bounds(walls[1]).min.z);
    for(const [index,rail] of rails.entries()){
      const base=bounds(rail),runner=bounds(runners[index]);
      near(base.max.y,runner.min.y);
      near(runner.max.y,rack.min.y);
      assert.ok(Math.min(base.max.x,runner.max.x)-Math.max(base.min.x,runner.min.x)>.11);
    }
    if(q.latched){
      near(x,closed);
      near(bounds(item("fascia")).max.x,bounds(item("oven")).min.x);
      assert.ok(dish.min.x>bounds(item("oven")).min.x);
    }else near(item("indicator").material.emissiveIntensity,0);
  }
  near(x,closed);
  near(item("indicator").material.emissiveIntensity,1);
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
  test(hero+" holds both grips for the full slide and releases only after seating",()=>{
    const {room,root,item}=setup(),ticket=room.reserve(hero),point=new Vector3();
    const owners=[];
    for(let i=0;i<=360;i++){
      const t=i/60,p=partnerPose("oven",t,role),q=p.oven;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      if(q.owner!==owners.at(-1))owners.push(q.owner);
      if(q.slide>0 && !q.latched)assert.equal(q.owner,"both");
      for(const side of ["left","right"]){
        const key=hand(p,side==="right");
        if(q.owner==="both"){
          assert.equal(q[side].grip,1);
          assert.equal(key.wrap,1);
          item(side+" grip").getWorldPosition(point);
          if(role){point.x*=-1;point.z*=-1;}
          const delta=new Vector3(...key.palm).sub(point);
          near(delta.length(),role?.06074:side==="right"?.06622:.067585);
          near(delta.y,0);
        }
      }
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(n=>n>=0&&n<=1));
    }
    assert.deepEqual(owners,["rails","both","rails"]);
    assert.ok(ovenState(4.11).right.grip<ovenState(4.11).left.grip);
    for(const right of [true,false])assert.deepEqual(hand(partnerPose("oven",6,role),right),
      hand(partnerPose("oven",0,role),right));
  });

  test(hero+" checks the closed oven with planted feet and free hands",()=>{
    const {room,item}=setup(true),ticket=room.reserve(hero);
    for(let i=0;i<=300;i++){
      const t=i/60,p=partnerPose("ovenCheck",t,role);
      assert.ok(ticket.draw(t));
      near(item("drawer").position.x,ovenGeometry.closed);
      near(item("indicator").material.emissiveIntensity,1);
      for(const right of [true,false])assert.equal(hand(p,right).wrap,0);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      if(i===140){
        assert.ok(p.squat>.12 && p.bow>.5);
        if(!role)assert.ok(p.gap>=.15,"preserve knee clearance");
      }
      if(i===210)assert.ok(expression(p).smile>.2);
      if(i===300){near(p.bow,0);near(p.squat,0);near(p.gap,0);}
    }
  });
}

for(const checking of [false,true]){
  const action=checking?"Inspection":"Loading";
  test(action+" rejects missing pieces, busy hands and partial reservations",()=>{
    for(const key of ["oven","drawer","dish","rack","left grip","right grip","island"]){
      const {room,item,locks}=setup(checking);
      locks.set(key,"other");
      assert.equal(room.reserve("Dorian"),null);
      assert.deepEqual([...locks],[[key,"other"]]);
      locks.clear();
      item(key).visible=false;
      assert.equal(room.reserve("Vesper"),null);
      assert.equal(locks.size,0);
    }
    for(const key of ["leftBusy","rightBusy"])assert.equal(setup(checking).room.reserve("Dorian",{[key]:true}),null);
  });

  test(action+" cancels on a new obstruction at four headings, including inside the oven",()=>{
    for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2])for(const point of [[.37,.438],[.95,.3]]){
      const {room,scene,root,locks}=setup(checking),obstacles=[];
      scene.rotation.y=angle;
      const ticket=room.reserve("Vesper",{obstacles});
      assert.ok(ticket.draw(2.55));
      const {x,z}=root.worldToLocal(root.localToWorld(new Vector3(point[0],1,point[1])));
      obstacles.push({x,z,radius:.012});
      assert.equal(ticket.draw(2.57),false);
      assert.equal(root.visible,false);
      assert.equal(locks.size,0);
      assert.equal(room.reserve("Dorian",{obstacles}),null);
    }
  });

  test(action+" aborts if the rack tilts, the casserole shifts or the rail is removed",()=>{
    for(const key of ["rack","dish","rail"]){
      const {room,item,locks}=setup(checking),ticket=room.reserve("Dorian");
      ticket.draw(2.77);
      if(key==="rack")item(key).rotation.z=.11;
      if(key==="dish")item(key).position.x+=.12;
      if(key==="rail")item(key).removeFromParent();
      assert.equal(ticket.draw(2.79),false);
      assert.equal(locks.size,0);
      assert.equal(room.reserve("Vesper"),null);
    }
  });
}

test("A lost claim never clears the next cook's lock or leaves a second dish",()=>{
  const {room,item,locks,root}=setup(),other=setup(true,locks);
  for(const t of [.5,1.9,2.88,3.36,3.85,4.16,5.2]){
    const ticket=room.reserve("Vesper");
    ticket.draw(t);
    assert.equal(other.room.reserve("Dorian"),null);
    locks.set("rack","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["rack","other"]]);
    near(item("drawer").position.x,ovenGeometry.open);
    near(item("indicator").material.emissiveIntensity,0);
    assert.equal(root.visible,false);
    locks.clear();
    const next=other.room.reserve("Dorian");
    assert.ok(next.draw(2.2));
    ticket.release();
    assert.equal(ticket.draw(0),false);
    assert.equal(locks.get("drawer"),next);
    next.release();
    assert.equal(locks.size,0);
  }
});

test("Scrubbing preserves one dish and six rolls and turns the light off when opened",()=>{
  const {room,root,item}=setup(),ticket=room.reserve("Dorian");
  for(const t of [6,2.65,4.21,1.22,0,3.84]){
    assert.ok(ticket.draw(t));
    near(item("drawer").position.x,ovenState(t).x);
    near(item("indicator").material.emissiveIntensity,ovenState(t).light);
    assert.equal(root.getObjectsByProperty("name","roll").length,6);
    assert.equal(root.getObjectsByProperty("name","dish").length,1);
  }
});
