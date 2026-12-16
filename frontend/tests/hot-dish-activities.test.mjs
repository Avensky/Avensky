import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { hotDishTake, hotDishState, carrier } from "../previews/home-greetings/hot-dish-motion.mjs";
import { hotDishRoom, ovenRoom } from "../previews/home-greetings/oven-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function setup(){
  const scene=new Scene(),locks=new Map(),room=hotDishRoom(scene,locks),root=scene.children[0];
  const item=name=>root.getObjectByName(name);
  return {room,locks,scene,root,item,bounds:name=>new Box3().setFromObject(item(name))};
}

test("Both cooks are scanned and out-of-range seeks stay supported",()=>{
  assert.deepEqual(suite({hotDish:hotDishTake}).map(j=>j.label),
    ["Take out a hot dish · Vesper","Take out a hot dish · Dorian"]);
  assert.deepEqual(hotDishState(-1),hotDishState(0));
  assert.deepEqual(hotDishState(12),hotDishState(7));
});

test("The carrier lifts off a fixed rack, clears its lip and lands level on the trivet",()=>{
  const {room,root,bounds}=setup(),ticket=room.reserve("Dorian");
  root.updateMatrixWorld(true);
  const rack=bounds("rack"),pad=bounds("trivet"),wall=bounds("shell");
  near(pad.min.y,bounds("island").max.y);
  near(rack.min.y,bounds("rail").max.y);
  assert.ok(pad.max.x<rack.min.x);
  let last=hotDishState(0);
  for(let i=0;i<=420;i++){
    const t=i/60,q=hotDishState(t);
    assert.ok(ticket.draw(t));
    root.updateMatrixWorld(true);
    const tray=bounds("tray"),dish=bounds("dish"),load=bounds("carrier");
    near(tray.max.y,dish.min.y);
    assert.ok(rack.equals(bounds("rack")));
    assert.ok(load.max.y<bounds("roof").min.y && load.max.x<bounds("back").min.x);
    assert.ok(load.min.z>wall.max.z && load.max.z< -wall.max.z);
    assert.ok(last.x>=q.x && Math.hypot(q.x-last.x,q.bottom-last.bottom)<.0042);
    if(q.pull>0 && q.pull<1)near(tray.min.y,rack.max.y+.045);
    if(q.lower>0)assert.ok(load.max.x<rack.min.x-.015);
    if(q.support==="rack"){
      near(tray.min.y,rack.max.y);
      assert.ok(tray.min.x>rack.min.x && tray.max.x<rack.max.x);
    }
    if(q.support==="trivet"){
      near(tray.min.y,pad.max.y);
      assert.ok(tray.min.x>pad.min.x && tray.max.x<pad.max.x);
      assert.ok(tray.min.z>pad.min.z && tray.max.z<pad.max.z);
    }
    last=q;
  }
});

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  const hand=(p,right)=>handTarget(p,right,role?1.36:1.46,.58,.05);
  test(hero+" closes both hands before lifting, opens after landing and returns to rest",()=>{
    const {room,root,item}=setup(),ticket=room.reserve(hero),point=new Vector3();
    const phases=[];
    for(let i=0;i<=420;i++){
      const t=i/60,p=partnerPose("hotDish",t,role),q=p.oven;
      assert.ok(ticket.draw(t));
      root.updateMatrixWorld(true);
      if(q.support!==phases.at(-1))phases.push(q.support);
      for(const side of ["left","right"]){
        const key=hand(p,side==="right");
        if(t>=1.64 && t<=5.06 || q.support==="both"){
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
    assert.deepEqual(phases,["rack","both","trivet"]);
    assert.ok(hotDishState(5.18).right.grip<hotDishState(5.18).left.grip);
    for(const right of [true,false])assert.deepEqual(hand(partnerPose("hotDish",7,role),right),
      hand(partnerPose("hotDish",0,role),right));
  });
}

test("A cook needs two free hands, both insulated grips and an available landing surface",()=>{
  for(const key of ["oven","carrier","dish","rack","left grip","right grip","island","trivet"]){
    const {room,item,locks}=setup();
    locks.set(key,"other");
    assert.equal(room.reserve("Dorian"),null);
    assert.deepEqual([...locks],[[key,"other"]]);
    locks.clear();
    item(key).visible=false;
    assert.equal(room.reserve("Vesper"),null);
    assert.equal(locks.size,0);
  }
  for(const key of ["leftBusy","rightBusy"])assert.equal(setup().room.reserve("Dorian",{[key]:true}),null);
});

test("Blockers stop pickup at four headings, including behind the leading rim",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2])for(const point of [[.37,.438],[.815,.2]]){
    const {room,scene,root,locks}=setup(),obstacles=[];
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

test("A tilted trivet, displaced dish or missing handle cancels the carry",()=>{
  for(const key of ["trivet","dish","left grip"]){
    const {room,item,locks}=setup(),ticket=room.reserve("Dorian");
    ticket.draw(3);
    if(key==="trivet")item(key).rotation.z=.11;
    if(key==="dish")item(key).position.x+=.12;
    if(key==="left grip")item(key).removeFromParent();
    assert.equal(ticket.draw(3.02),false);
    assert.equal(locks.size,0);
    assert.equal(room.reserve("Vesper"),null);
  }
});

test("Scrubbing and interruption restore one load without clearing another cook's claim",()=>{
  const {room,item,locks,root,scene}=setup(),other=ovenRoom(scene,locks);
  for(const t of [.5,1.9,2.88,3.76,4.46,5.2,7]){
    const ticket=room.reserve("Vesper");
    for(const sample of [7,0,4.1,t]){
      assert.ok(ticket.draw(sample));
      near(item("carrier").position.x,hotDishState(sample).x);
      assert.equal(root.getObjectsByProperty("name","roll").length,6);
      assert.equal(root.getObjectsByProperty("name","dish").length,1);
    }
    assert.equal(other.reserve("Dorian"),null);
    locks.set("trivet","other");
    assert.equal(ticket.draw(t+.01),false);
    assert.deepEqual([...locks],[["trivet","other"]]);
    near(item("carrier").position.x,carrier.start);
    near(item("carrier").position.y,hotDishState(0).bottom);
    assert.equal(root.visible,false);
    locks.clear();
    const next=other.reserve("Dorian");
    assert.ok(next.draw(2.2));
    ticket.release();
    assert.equal(ticket.draw(0),false);
    assert.equal(locks.get("oven"),next);
    next.release();
    assert.equal(locks.size,0);
  }
});
