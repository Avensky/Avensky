import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { carton, fridgeTakes, island, jar } from "../previews/home-greetings/fridge-motion.mjs";
import { fridgeRoom } from "../previews/home-greetings/fridge-room.mjs";
import { partnerPose, handTarget, expression } from "../previews/home-greetings/motion.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" differs from "+b);
function setup(locks=new Map()){
  const scene=new Scene(), room=fridgeRoom(scene,locks);
  const root=scene.children[0],[door,stock]=root.children;
  const food=root.getObjectByName("leftovers"),crate=root.getObjectByName("groceries");
  return {room,locks,root,door,stock,food,crate};
}

for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" unpacks one jar and sets it on the shelf before releasing",()=>{
    const {room,food,crate,root,door}=setup();
    const ticket=room.reserve("groceries",hero),sign=role?-1:1;
    const pose=t=>partnerPose("groceries",t,role);
    const hands=p=>[false,true].map(right=>handTarget(p,right,role?1.36:1.46,.58,.05));
    const owners=new Set(),packed=crate.children.map(c=>c.position.clone());
    let previous;
    for(let frame=0;frame<=60*fridgeTakes.groceries.duration;frame++){
      const t=frame/60,p=pose(t),q=p.fridge,f=q.food;
      assert.equal(ticket.draw(t),true);
      assert.ok(root.visible && crate.visible && crate.parent.visible);
      assert.equal(root.getObjectsByProperty("name","leftovers").length,1);
      crate.children.forEach((c,i)=>assert.ok(c.position.equals(packed[i])));
      const at=food.getWorldPosition(new Vector3());
      near(at.x,f.x*sign);
      near(at.z,f.z*sign);
      near(at.y,f.y);
      if(previous)assert.ok(at.distanceTo(previous)<.012);
      previous=at;
      owners.add(f.owner);
      const [left,right]=hands(p);
      if(f.owner==="carton"){
        near(f.y,island.height+carton.base);
        near(f.x,jar.place[0]);
        near(f.z,jar.place[2]);
      }else if(f.owner==="left"){
        assert.equal(q.open,1);
        assert.equal(q.owner,"right");
        assert.equal(f.grip,1);
        assert.equal(left.wrap,1);
        assert.equal(right.wrap,1);
        near(Math.hypot(left.palm[0]-f.x,left.palm[2]-f.z),role?.06074:.067585);
        near(left.palm[1],f.y+.09);
        near(Math.hypot(right.palm[0]-q.x,right.palm[2]-q.z),role?.06074:.06627);
      }else{
        assert.equal(f.owner,"shelf");
        jar.shelf.forEach((v,i)=>near(food.position.getComponent(i),v));
      }
      if(f.z>jar.place[2]+.001)assert.ok(f.y>island.height+carton.rim);
      if(f.x+.034>.661)assert.ok(f.y>=1.4-1e-8 && f.z-.034>-.091);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
    }
    assert.deepEqual([...owners],["carton","left","shelf"]);
    assert.equal(pose(4.25).fridge.food.grip,1);
    assert.equal(pose(7.25).fridge.food.grip,1);
    assert.equal(pose(7.7).fridge.food.grip,0);
    assert.ok(expression(pose(7.65)).smile>expression(pose(0)).smile);
    assert.equal(door.rotation.y,0);
    assert.deepEqual(hands(pose(0)),hands(pose(11.4)));
    ticket.draw(0);
    near(food.position.y,island.height+carton.base);
    ticket.release();
    room.reserve("leftovers",hero);
    assert.equal(crate.visible,false);
    assert.deepEqual(food.position.toArray(),jar.shelf);
  });
}

test("Busy hands, obstacles by carton, transfer and shelf, and missing parts deny unpacking",()=>{
  const {room,locks}=setup();
  for(const options of [{busyHand:true},{leftBusy:true},...[ [ .19,-.69 ],[.36,-.23],[.70,.043] ]
    .map(([x,z])=>({obstacles:[{x,z,radius:.02}]}))]){
    assert.equal(room.reserve("groceries","Dorian",options),null);
    assert.equal(locks.size,0);
  }
  for(const part of [s=>s.crate,s=>s.crate.children[0],s=>s.food.children[1],s=>s.door]){
    const s=setup();
    part(s).removeFromParent();
    assert.equal(s.room.reserve("groceries","Vesper"),null);
    assert.equal(s.locks.size,0);
  }
});

test("A shelf filled before or during the carry cancels in each heading",()=>{
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const {room,root,stock,door,locks}=setup();
    root.parent.rotation.y=angle;
    const blocker=stock.children[1].clone();
    blocker.position.set(.73,1.45,.04);
    stock.add(blocker);
    assert.equal(room.reserve("groceries","Dorian"),null);
    blocker.removeFromParent();
    const ticket=room.reserve("groceries","Dorian");
    assert.equal(ticket.draw(5.68),true);
    stock.add(blocker);
    assert.equal(ticket.draw(6.1),false);
    assert.equal(locks.size,0);
    assert.equal(door.rotation.y,0);
    assert.equal(root.visible,false);
  }
});

test("Two local clients preserve replacement claims on interrupted pickup, carry and release",()=>{
  for(const key of ["fridge","island","groceries","shelf"]){
    for(const t of [2.45,4.25,5.68,7.28,8.3]){
      const a=setup(),b=setup(a.locks);
      const first=a.room.reserve("groceries","Vesper");
      assert.equal(first.draw(t),true);
      assert.equal(b.room.reserve("groceries","Dorian"),null);
      a.locks.set(key,"other");
      assert.equal(first.draw(t+.01),false);
      assert.deepEqual([...a.locks],[[key,"other"]]);
      assert.equal(b.room.reserve("groceries","Dorian"),null);
      a.locks.delete(key);
      const next=b.room.reserve("groceries","Dorian");
      first.release();
      assert.equal(first.draw(5.7),false);
      assert.equal(a.locks.get(key),next);
      next.release();
      assert.equal(a.locks.size,0);
    }
  }
});

test("A missing lid or lost island also cancels an outbound leftovers transfer",()=>{
  for(const id of ["groceries","leftovers"])for(const missing of [true,false]){
    const {room,food,locks,root}=setup(),ticket=room.reserve(id,"Dorian");
    ticket.draw(5.7);
    if(missing)food.children[1].removeFromParent();
    else locks.delete("island");
    assert.equal(ticket.draw(5.8),false);
    assert.equal(root.visible,false);
    assert.equal(locks.size,0);
  }
});
