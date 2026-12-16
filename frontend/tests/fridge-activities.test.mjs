import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { fridgeTakes, fridgeState, hinge, pull, cabinet } from "../previews/home-greetings/fridge-motion.mjs";
import { fridgeRoom, swingClear } from "../previews/home-greetings/fridge-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";
import { suite } from "../previews/home-greetings/joint-audit.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" differs from "+b);
function setup(occupied){
  const scene=new Scene(),room=fridgeRoom(scene,occupied);
  const root=scene.children[0],[door,stock]=root.children;
  const [panel,,bar]=door.children;
  return {room,root,door,panel,bar,stock};
}

test("All refrigerator actions exercise both fitted rigs in the joint audit",()=>{
  const jobs=suite(fridgeTakes);
  assert.equal(new Set(jobs.map(j=>j.label)).size,8);
  assert.equal(jobs.length,8);
  assert.ok(jobs.every(j=>j.take.solo));
  assert.deepEqual(cabinet,{width:1.225068,height:2.184513,depth:.653581});
});

for(const id of ["fridge","emptyFridge"])for(const role of [0,1]){
  const take=fridgeTakes[id];
  const hero=role?"Vesper":"Dorian",sign=role?-1:1;
  test(hero+" "+id+" holds the rotating pull, scans shelves and returns outside the torso",()=>{
    const {room,door,stock,bar}=setup(), ticket=room.reserve(id,hero);
    assert.ok(ticket);
    assert.equal(stock.visible,!take.empty);
    const pose=t=>partnerPose(id,t,role);
    const hands=p=>[true,false].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
    let held=0,last=0;
    for(let i=0;i<=504;i++){
      const t=i/60,q=fridgeState(id,t),p=pose(t);
      ticket.draw(t);
      near(door.rotation.y,q.angle);
      near(Math.hypot(q.x-hinge[0],q.z-hinge[1]),Math.hypot(...pull));
      const at=bar.getWorldPosition(new Vector3());
      near(at.x,sign*q.x);
      near(at.z,sign*q.z);
      const [right,left]=hands(p);
      assert.equal(left.wrap,0);
      assert.ok(left.palm[2]<-.26 && right.palm[2]>.025);
      assert.ok(Object.values(expression(p)).every(v=>v>=0&&v<=1));
      if(q.angle>0)assert.equal(q.owner,"right");
      if(q.owner){
        held++;
        assert.equal(right.wrap,1);
        const [x,y,z]=right.palm;
        near(y,at.y);
        near(Math.hypot(x-q.x,z-q.z),role?.06074:.06627);
        // Guard the fitted thumb and fingertips against turning into the bar.
        const side=Math.atan2(x-q.x,z-q.z);
        near(side+.58*q.open,role?-.2567:-.361);
        near(Math.atan2(-right.along[2],right.along[0])+.58*q.open,role?.2:.17);
      }
      assert.ok(Math.abs(q.angle-last)<.03);
      last=q.angle;
    }
    assert.ok(held>340);
    assert.equal(last,0);
    assert.ok(pose(4.42).pitch>pose(3.34).pitch+.35);
    assert.deepEqual(hands(pose(0)),hands(pose(take.duration)));
    ticket.draw(3);
    near(door.rotation.y,1.44);
    ticket.draw(0);
    near(door.rotation.y,0);
  });
}

test("Empty shelves change the reaction without moving or duplicating any food",()=>{
  const {room,stock}=setup(), inventory=stock.children.slice();
  const t=5.27, yes=partnerPose("fridge",t,0), no=partnerPose("emptyFridge",t,0);
  assert.ok(yes.face.smile>no.face.smile && no.face.brow>yes.face.brow && yes.nod>no.nod);
  for(const id of ["emptyFridge","fridge","emptyFridge"]){
    const ticket=room.reserve(id,"Vesper");
    ticket.draw(t);
    assert.equal(stock.visible,id==="fridge");
    assert.equal(stock.children.length,inventory.length);
    inventory.forEach((item,i)=>assert.equal(item,stock.children[i]));
    ticket.release();
  }
});

test("A narrow aisle or a blocked pull prevents opening, including between endpoints",()=>{
  const {room}=setup();
  const q=fridgeState("fridge",2.04);
  for(const heading of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const c=Math.cos(heading),s=Math.sin(heading);
    const worldX=c*q.x+s*q.z,worldZ=c*q.z-s*q.x;
    const obstacles=[{x:c*worldX-s*worldZ,z:s*worldX+c*worldZ,radius:.017}];
    assert.equal(swingClear(obstacles),false);
    assert.equal(room.reserve("fridge","Dorian",{obstacles}),null);
  }
  assert.equal(swingClear([{x:0,z:0,radius:.2}]),true);
});

test("Missing components and busy right hands deny use before claiming the appliance",()=>{
  const busy=new Map(),{root,room,door,panel,bar,stock}=setup(busy);
  assert.equal(room.reserve("fridge","Vesper",{busyHand:true}),null);
  for(const item of [door,panel,bar,stock.children[0],root.children.at(-1)]){
    const parent=item.parent;
    parent.remove(item);
    assert.equal(room.reserve("fridge","Vesper"),null);
    assert.equal(busy.size,0);
    parent.add(item);
  }
});

test("Interrupt releases a shared local reservation and stale draws cannot reopen the door",()=>{
  const busy=new Map(),a=setup(busy),b=setup(busy);
  for(const t of [.78,1.26,2.07,4.42,6.7,7.43]){
    const first=a.room.reserve("fridge","Dorian");
    first.draw(t);
    assert.equal(b.room.reserve("emptyFridge","Vesper"),null);
    first.release();
    const next=b.room.reserve("emptyFridge","Vesper");
    next.draw(3);
    first.draw(3);
    first.release();
    assert.equal(a.door.rotation.y,0);
    assert.equal(a.root.visible,false);
    assert.equal(busy.get("fridge"),next);
    near(b.door.rotation.y,1.44);
    next.release();
    assert.equal(busy.size,0);
  }
});
