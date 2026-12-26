import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3,Box3} from "three";
import {carryDishesTake,carryDishesState,carryGeometry as g} from "../previews/home-greetings/carry-dishes-motion.mjs";
import {carryDishesRoom} from "../previews/home-greetings/carry-dishes-room.mjs";
import {clearTableRoom} from "../previews/home-greetings/clear-table-room.mjs";
import {clearTableTake} from "../previews/home-greetings/clear-table-motion.mjs";
import {drainRoom} from "../previews/home-greetings/drain-room.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
import {plateSurfaceDistance,scanCarryContact,carryContactLimits} from "../previews/home-greetings/carry-contact-check.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const setup=()=>{const scene=new Scene(),dining=new Map(),kitchen=new Map(),room=carryDishesRoom(scene,dining,kitchen);return {scene,dining,kitchen,room};};
test("Carry dishes supports both directions and both heroes in the strict suite",()=>{
  assert.throws(()=>carryDishesTake(0),RangeError);
  assert.deepEqual(suite({carryDishes:carryDishesTake()}).map(j=>[j.partner,j.take.side]),[
    ["Dorian",1],["Vesper",1],["Dorian",-1],["Vesper",-1]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())for(const side of [-1,1]){
  test(hero+" walks one used plate to the "+side+" sink without losing support or sliding planted feet",()=>{
    const {scene,dining,kitchen,room}=setup(),take=carryDishesTake(side),ticket=room.reserve(take,hero);
    assert.ok(ticket);
    const plate=scene.getObjectByName("used plate"),root=plate.parent,sign=role?-1:1,owners=[];
    const board=scene.getObjectByName("collection and drainboard"),sink=scene.getObjectByName("sink station");
    let prev;
    for(let i=0;i<=Math.ceil(take.duration*60);i++){
      const t=Math.min(take.duration,i/60),q=carryDishesState(t,take),p=partnerPose("carryDishes",t,role,false,take);
      assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
      const pos=plate.getWorldPosition(new Vector3());near(pos.x,sign*q.plate.x);near(pos.y,q.plate.y);near(pos.z,sign*q.plate.z);
      assert.equal(q.count,1);assert.equal(plate.userData.owner,q.owner);assert.equal(plate.parent,root);assert.equal(root.getObjectsByProperty("name","used plate").length,1);
      if(owners.at(-1)!==q.owner)owners.push(q.owner);
      assert.ok(p.feet.some(f=>f[1]===0),"one foot must stay planted");
      for(const [j,f] of p.feet.entries()) {
        assert.ok(f[1]>=0&&f[1]<=.055001);
        if(prev&&f[1]===0&&prev.feet[j][1]===0)assert.deepEqual(f,prev.feet[j]);
      }
      near(p.offset,(p.feet[0][2]+p.feet[1][2])/2);
      assert.ok(Object.values(expression(p)).every(x=>x>=0&&x<=1));
      if(q.owner==="both hands"){
        assert.equal(q.left.grip,1);assert.equal(q.right.grip,1);
        for(const right of [false,true]){
          const key=handTarget(p,right,role?1.36:1.46,.58,.05);
          near(key.palm[0]-p.gap,q.plate.x-.057+(role?.019696:0));
          near(key.palm[1],q.plate.y+.0905+(role?.009159:0));
          near(key.palm[2]+p.offset,q.plate.z+(right?1:-1)*(.140+(role?.016394:0)));
        }
      }
      const pb=new Box3().setFromObject(plate,true),bb=new Box3().setFromObject(board,true);
      assert.ok(pb.min.y>=bb.max.y-1e-7);
      if(q.owner!=="both hands"){near(pb.min.y,bb.max.y);assert.ok(pb.min.x>=bb.min.x&&pb.max.x<=bb.max.x&&pb.min.z>=bb.min.z&&pb.max.z<=bb.max.z,"plate unsupported");}
      // Does not reach through the basin's side / tap.
      for(const part of sink.children.filter(o=>o.name.startsWith("sink")||o.name.startsWith("tap"))){
        assert.equal(pb.intersectsBox(new Box3().setFromObject(part,true)),false,part.name+" at "+t);
      }
      prev=q;
    }
    assert.deepEqual(owners,["collection station","both hands","sink drainboard"]);
    near(prev.offset,side*g.travel);
    assert.deepEqual(prev.feet,[[0,0,side*g.travel],[0,0,side*g.travel]]);
    for(const right of [false,true]){
      const hand=t=>handTarget(partnerPose("carryDishes",t,role,false,take),right,role?1.36:1.46,.58,.05);
      assert.deepEqual(hand(0),hand(take.duration));
    }
    const end=plate.position.clone();assert.ok(ticket.draw(0));assert.ok(ticket.draw(take.duration));assert.ok(plate.position.equals(end));
    ticket.release();assert.equal(dining.size,0);assert.equal(kitchen.size,0);assert.equal(root.visible,false);near(plate.position.z,0);
  });
}
test("Missing, occupied, dropped, busy or blocked swept route denies without partial claims",()=>{
  for(const c of [{available:false},{actorAvailable:false},{leftBusy:true},{rightBusy:true},{plateMissing:true},{collectionMissing:true},
    {sinkMissing:true},{sinkOccupied:true},{drainboardOccupied:true},{routeBlocked:true},{plateUnstable:true},{plateDropped:true},
    {obstacles:[{x:0,z:.30,radius:.1}]},{obstacles:[{x:0,z:.75,radius:.1}]},{obstacles:[null]},{obstacles:[{x:0,z:0,radius:-1}]},{obstacles:"invalid"}]){
    const {room,dining,kitchen}=setup();assert.equal(room.reserve(carryDishesTake(),"Dorian",c),null);assert.equal(dining.size+kitchen.size,0);
  }
  const {room}=setup();assert.ok(room.reserve(carryDishesTake(),"Vesper",{obstacles:[{x:-1,z:.3,radius:.1}]}));
});
test("Drop/interrupt at grip, walking, place or release clears only its reservations and allows replay",()=>{
  for(const t of [1.4,3.2,5.15,6.6,7.2]){
    const {room,dining,kitchen,scene}=setup(),conditions={};
    const a=room.reserve(carryDishesTake(),"Vesper",conditions);assert.ok(a.draw(t));
    conditions.plateDropped=true;assert.equal(a.draw(t+.01),false);
    assert.equal(dining.size+kitchen.size,0);assert.equal(scene.children[0].visible,false);
    near(scene.getObjectByName("used plate").position.z,0);
    const b=room.reserve(carryDishesTake(-1),"Dorian");assert.ok(b);a.release();assert.ok(b.draw(6.9));b.release();
    assert.equal(dining.size+kitchen.size,0);
  }
});
test("One shared plate and sink cannot be reserved by different actors or competing actions",()=>{
  const {scene,dining,kitchen,room}=setup(),clear=clearTableRoom(scene,dining),drain=drainRoom(scene,kitchen);
  const a=room.reserve(carryDishesTake(),"Dorian");assert.ok(a);
  assert.equal(clear.reserve(clearTableTake(),"Vesper"),null);assert.equal(drain.reserve("Vesper"),null);
  kitchen.set("sink","other actor");assert.equal(a.draw(3.5),false);
  assert.deepEqual([...kitchen],[["sink","other actor"]]);assert.equal(dining.size,0);
  kitchen.clear();const b=drain.reserve("Vesper");assert.ok(b);assert.equal(room.reserve(carryDishesTake(),"Dorian"),null);b.release();
  const c=clear.reserve(clearTableTake(),"Vesper");assert.ok(c);assert.equal(room.reserve(carryDishesTake(),"Dorian"),null);c.release();
});
test("Anchors, prop identity and external mutations revoke the ticket rather than sliding the fixture",()=>{
  for(const [name,mutate] of [["ceramic",o=>o.removeFromParent()],["sink station",o=>o.position.z+=.02],["tap stem",o=>o.visible=false],["used plate",o=>o.position.x+=.03]]){
    const {scene,room,dining,kitchen}=setup(),ticket=room.reserve(carryDishesTake(),"Vesper");assert.ok(ticket.draw(4.1));
    mutate(scene.getObjectByName(name));assert.equal(ticket.draw(4.12),false);assert.equal(dining.size+kitchen.size,0);
  }
});
test("Fitted plate contact measures signed penetration and caps; absence of fitted mesh is not a pass",()=>{
  near(plateSurfaceDistance(new Vector3(0,0,0)),0);
  assert.ok(plateSurfaceDistance(new Vector3(0,.01,0))<0);
  near(plateSurfaceDistance(new Vector3(g.radius,.028,0)),0);
  assert.ok(plateSurfaceDistance(new Vector3(g.radius-.003,.028,0))<0);
  near(plateSurfaceDistance(new Vector3(g.radius+.002,.028,0)),.002);
  assert.equal(carryContactLimits.penetration,.0005);
  assert.throws(()=>scanCarryContact({hero:"Vesper",take:carryDishesTake(),root:new Scene(),ticket:{},plate:{}}),/visible fitted hands and clothing/);
});
