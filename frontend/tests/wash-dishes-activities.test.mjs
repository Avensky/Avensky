import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Box3,Vector3} from "three";
import {washDishesTake as take,washDishesState,washGeometry as g} from "../previews/home-greetings/wash-dishes-motion.mjs";
import {washDishesRoom} from "../previews/home-greetings/wash-dishes-room.mjs";
import {carryDishesRoom} from "../previews/home-greetings/carry-dishes-room.mjs";
import {carryDishesTake} from "../previews/home-greetings/carry-dishes-motion.mjs";
import {scrapeScrapsRoom} from "../previews/home-greetings/scrape-scraps-room.mjs";
import {scrapeTake} from "../previews/home-greetings/scrape-scraps-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const setup=()=>{const scene=new Scene(),dining=new Map(),kitchen=new Map(),room=washDishesRoom(scene,dining,kitchen);return {scene,dining,kitchen,room};};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test("Wash dishes registers both fitted hero cases and retains a single stable action ID",()=>{
  assert.deepEqual(suite({washDishes:take}).map(j=>[j.id,j.partner]),[["washDishes","Vesper"],["washDishes","Dorian"]]);
});
for(const [role,hero] of ["Dorian","Vesper"].entries())test(hero+" washes one supported plate with one sponge, releases and returns",()=>{
  const {scene,dining,kitchen,room}=setup(),ticket=room.reserve(hero);assert.ok(ticket);
  const plate=scene.getObjectByName("wash plate"),sponge=scene.getObjectByName("wash sponge"),rack=scene.getObjectByName("wash rack"),rest=scene.getObjectByName("sponge rest"),water=scene.getObjectByName("rinse stream"),root=plate.parent;
  const hand=(t,right)=>handTarget(partnerPose("washDishes",t,role,false,take),right,role?1.36:1.46,.58,.05);
  for(const rail of root.getObjectsByProperty("name","rack support rail")){
    const railBounds=new Box3().setFromObject(rail,true),rackBounds=new Box3().setFromObject(rack,true);
    near(railBounds.max.y,rackBounds.min.y);assert.ok(railBounds.min.x<=rackBounds.max.x&&railBounds.max.x>=rackBounds.min.x);
  }
  const owners=[];let dirt=[1,1],wet=false,scrub=0;
  for(let i=0;i<=Math.ceil(take.duration*60);i++){
    const t=Math.min(take.duration,i/60),q=washDishesState(t),pose=partnerPose("washDishes",t,role,false,take);
    assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
    assert.deepEqual(pose.feet,[[0,0,0],[0,0,0]]);
    assert.ok(Object.values(expression(pose)).every(x=>x>=0&&x<=1));
    assert.equal(plate.userData.owner,"wash rack");assert.equal(plate.parent,root);assert.equal(sponge.parent,root);assert.equal(root.getObjectsByProperty("name","wash plate").length,1);assert.equal(root.getObjectsByProperty("name","wash sponge").length,1);
    assert.deepEqual(plate.position.toArray(),g.plate);assert.deepEqual(sponge.position.toArray(),q.sponge);
    assert.equal(sponge.userData.owner,q.owner);if(owners.at(-1)!==q.owner)owners.push(q.owner);
    const pb=new Box3().setFromObject(plate,true),rb=new Box3().setFromObject(rack,true),sb=new Box3().setFromObject(sponge,true);
    near(pb.min.y,rb.max.y);assert.ok(rb.min.x<=pb.min.x&&rb.max.x>=pb.max.x&&rb.min.z<=pb.min.z&&rb.max.z>=pb.max.z);
    if(q.owner==="sponge rest"){near(sb.min.y,new Box3().setFromObject(rest,true).max.y);}else assert.equal(q.grip,1);
    assert.ok(sb.min.y>=g.top-1e-7);
    if(t>=2.8&&t<=5.08){
      near(sb.min.y,g.top+.028);scrub++;
      for(const x of [-1,1])for(const z of [-1,1])assert.ok(Math.hypot(q.sponge[0]-.43+x*g.spongeSize[0]/2,q.sponge[2]+z*g.spongeSize[2]/2)<=g.radius-.006,"sponge corners cross plate rim at "+t);
    }
    assert.equal(water.visible,q.water>0);
    if(q.water>0){wet=true;assert.equal(q.owner,"sponge rest");assert.equal(q.steady,1);assert.deepEqual(q.dirt,[0,0]);}
    for(const [j,v] of q.dirt.entries()){
      assert.ok(v<=dirt[j]);
      if(v<dirt[j]){const mark=plate.getObjectByName("food mark "+j);assert.ok(Math.abs(g.plate[0]+mark.position.x-q.sponge[0])<=g.spongeSize[0]/2+.012);assert.ok(Math.abs(mark.position.z-q.sponge[2])<=g.spongeSize[2]/2+.012);}
    }
    dirt=q.dirt;
  }
  assert.ok(wet&&scrub>100);assert.deepEqual(owners,["sponge rest","right","sponge rest"]);assert.deepEqual(dirt,[0,0]);
  for(const right of [true,false])assert.deepEqual(hand(0,right),hand(take.duration,right));
  assert.ok(ticket.draw(0));assert.deepEqual(washDishesState(0).dirt,[1,1]);assert.ok(ticket.draw(take.duration));ticket.release();assert.equal(dining.size+kitchen.size,0);
  assert.equal(root.visible,false);assert.equal(water.visible,false);
});
test("Missing prop/actor, occupied basin, busy hands, blocked route and water unavailable deny without partial claims",()=>{
 for(const c of [{available:false},{actorAvailable:false},{leftBusy:true},{rightBusy:true},{plateMissing:true},{spongeMissing:true},{tapMissing:true},{sinkMissing:true},{sinkOccupied:true},{routeBlocked:true},{waterUnavailable:true},{plateUnstable:true},{spongeDropped:true},{obstacles:[{x:0,z:.1,radius:.1}]},{obstacles:[null]},{obstacles:"invalid"}]){
   const {dining,kitchen,room}=setup();assert.equal(room.reserve("Vesper",c),null);assert.equal(dining.size+kitchen.size,0);
 }
});
test("An approaching obstacle interrupts an active wash without blocking a clear aisle",()=>{
 const {room,dining,kitchen}=setup(),c={obstacles:[{x:-1,z:.1,radius:.1}]},a=room.reserve("Vesper",c);
 assert.ok(a.draw(3.27));c.obstacles.push({x:0,z:0,radius:.1});assert.equal(a.draw(3.28),false);assert.equal(dining.size+kitchen.size,0);
});
test("Interrupt during grip, scrub, rinse or return stops stream, rolls back fixture and releases only its own claims",()=>{
 for(const t of [1.5,3.27,6.4,7.3,8.25,9.6]){
  const {scene,room,dining,kitchen}=setup(),c={},a=room.reserve("Vesper",c);
  assert.ok(a.draw(t));c.spongeDropped=true;assert.equal(a.draw(t+.01),false);
  assert.equal(scene.getObjectByName("rinse stream").visible,false);assert.equal(dining.size+kitchen.size,0);
  assert.deepEqual(scene.getObjectByName("wash sponge").position.toArray(),g.dock);
  const b=room.reserve("Dorian");assert.ok(b);a.release();assert.ok(b.draw(4));b.release();
 }
});
test("Shared plate and sink reservation denies competing carry/scrape, preserving a foreign claim",()=>{
 const {scene,room,dining,kitchen}=setup(),carry=carryDishesRoom(scene,dining,kitchen),scrape=scrapeScrapsRoom(scene,dining);
 const a=room.reserve("Vesper");assert.ok(a);assert.equal(carry.reserve(carryDishesTake(),"Dorian"),null);assert.equal(scrape.reserve(scrapeTake,"Dorian"),null);
 kitchen.set("sink","other actor");assert.equal(a.draw(7.2),false);assert.deepEqual([...kitchen],[["sink","other actor"]]);assert.equal(dining.size,0);
 kitchen.clear();const b=carry.reserve(carryDishesTake(),"Dorian");assert.ok(b);assert.equal(room.reserve("Vesper"),null);b.release();
 const c=scrape.reserve(scrapeTake,"Dorian");assert.ok(c);assert.equal(room.reserve("Vesper"),null);c.release();
});
test("Fixture mutation revokes the claim, rather than moving a held item or faucet",()=>{
 for(const [name,mutate] of [["wash sponge",o=>o.position.x+=.02],["wash plate",o=>o.position.z+=.01],["tap stem",o=>o.visible=false],["wash rack",o=>o.removeFromParent()]]){
  const {scene,room,dining,kitchen}=setup(),a=room.reserve("Vesper");assert.ok(a.draw(3.27));mutate(scene.getObjectByName(name));assert.equal(a.draw(3.28),false);assert.equal(dining.size+kitchen.size,0);
 }
});
import {spongeFaceDistance,scanWashContact} from "../previews/home-greetings/wash-contact-check.mjs";
test("Contact check rejects top-only touching as an opposing grip and fails closed without fitted mesh",()=>{
 const [x,y,z]=g.spongeSize.map(v=>v/2);
 near(spongeFaceDistance(new Vector3(-x,0,0),-1),0);
 near(spongeFaceDistance(new Vector3(x,0,0),1),0);
 assert.ok(spongeFaceDistance(new Vector3(0,y,0),1)>.0025);
 assert.ok(spongeFaceDistance(new Vector3(x,y+.01,z),1)>.0025);
 assert.throws(()=>scanWashContact({hero:"Vesper",root:new Scene(),ticket:{},station:new Scene()}),/visible fitted hands and clothing/);
});
