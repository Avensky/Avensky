import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import graph from "../../avenlab-server/src/assets/navigation/binational_practice.json" with {type:"json"};
import {centralParkingAccess} from "../src/navigation/lanes/centralParking.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
import {onLoganCourse} from "../src/game/hub/loganLap.ts";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";

const {objects}=doc.authored_layout;
const bays=objects.filter(o=>o.id.startsWith("sd-park-"));
const lots=objects.filter(o=>o.id.startsWith("sd-lot-"));
const owner=c=>c.parent().userData.id;
const near=(a,b,label,eps=.015)=>assert.ok(Math.abs(a-b)<eps,label+" "+a+" vs "+b);
const point=([x,y,z])=>({x,y,z});
const rotation=a=>({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)});
const car=new RAPIER.Cuboid(1,.9,2.4);

// Populate every other stall, including those across the aisle. Keep the
// probe car's ID so each maneuver can ignore only its own parked copy.
function occupied(bay) {
  return {id:bay.id,yaw:bay.yaw,position:bay.position,size:[2,1.8,4.8],solid:true,
    parts:[{shape:"box",solid:true,position:[0,.6,0],size:[1,1,1]}]};
}

// Rapier's shape queries can scan the full scene. Include every collider
// whose bounding circle reaches the route, including the width of a turn.
function* occupiedStreets() {
  const scene=[...objects,...bays.map(occupied)];
  const streets=Map.groupBy(bays,b=>centralParkingAccess(b).road);
  for(const group of streets.values()) {
    const points=group.flatMap(b=>{
      const {mouth,aisle}=centralParkingAccess(b);
      return [mouth,aisle,point(b.position)];
    });
    const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
    const left=Math.min(...xs),right=Math.max(...xs),near=Math.min(...zs),far=Math.max(...zs);
    const local=scene.filter(({position:[x,,z],size:[w,,d]})=>{
      const r=Math.hypot(w,d)/2+6;
      return x+r>=left && x-r<=right && z+r>=near && z-r<=far;
    });
    const world=makeWorld({objects:local});
    try { for(const bay of group) yield {world,bay}; }
    finally { world.free(); }
  }
}

function clear(world,bay,p,angle) {
  const hit=world.intersectionWithShape({...p,y:p.y+1.15},rotation(angle),car,
    undefined,undefined,undefined,undefined,c=>owner(c)!==bay.id);
  assert.ok(!hit,bay.id+" blocked by "+(hit && owner(hit))+" at "+[p.x,p.z]);
}

function tires(world,bay,p,angle,allowed,level=false) {
  for(const u of [-.85,.85]) for(const v of [-1.65,1.65]) {
    const tire=support(world,bay,{x:p.x+u*Math.cos(angle)+v*Math.sin(angle),y:p.y,
      z:p.z-u*Math.sin(angle)+v*Math.cos(angle)});
    assert.ok(allowed.includes(tire.id),bay.id+" tire on "+tire.id);
    if(level) near(tire.y,p.y,bay.id+" level deck");
  }
}

// Back into a parallel space from the matching travel lane along two
// tangent arcs, keeping the tires off the sidewalk throughout.
function parallel(world,bay,p,road,lanes) {
  const dir=Math.sign(bay.yaw),radius=4.8;
  const lane=lanes.find(l=>Math.sign(l.end.x-l.start.x)===dir);
  const shift=Math.abs(p.z-lane.start.z);
  const sweep=Math.acos(1-shift/(2*radius));
  for(let i=0;i<=24;i++) {
    const a=sweep*Math.min(i,24-i)/12;
    const x=radius*Math.sin(a),z=radius*(1-Math.cos(a));
    const pos={x:p.x+dir*(i>=12?x:2*radius*Math.sin(sweep)-x),
      y:p.y,z:p.z-dir*(i>=12?z:shift-z)};
    const angle=dir*Math.PI/2+a;
    clear(world,bay,pos,angle);
    tires(world,bay,pos,angle,[road]);
  }
}

function support(world,bay,p) {
  const hit=world.castRayAndGetNormal(new RAPIER.Ray({...p,y:p.y+1},{x:0,y:-1,z:0}),2,true,
    undefined,undefined,undefined,undefined,c=>owner(c)!==bay.id);
  assert.ok(hit?.normal.y>.98,bay.id+" missing wheel support at "+[p.x,p.z]);
  return {id:owner(hit.collider),y:p.y+1-hit.toi};
}

// Sample tire paths on both sides of the entrance. Include the actual
// street edge, sidewalk cut, ramp and aisle, even at the farthest stall.
function drive(world,bay,from,to,allowed,offsets) {
  const length=Math.hypot(to.x-from.x,to.z-from.z);
  const dx=(to.x-from.x)/length,dz=(to.z-from.z)/length;
  const steps=Math.ceil(length/.45);
  for(const offset of offsets) {
    let previous;
    for(let i=0;i<=steps;i++) {
      const t=i/steps;
      const p={x:from.x+dx*t*length-dz*offset,y:from.y+(to.y-from.y)*t,z:from.z+dz*t*length+dx*offset};
      const floor=support(world,bay,p);
      assert.ok(allowed.includes(floor.id),bay.id+" crosses "+floor.id+" at "+[p.x,p.z]);
      if(previous!==undefined) near(floor.y,previous,bay.id+" step across entrance",.09);
      if(offset===0) clear(world,bay,{...p,y:floor.y},Math.atan2(dx,dz));
      previous=floor.y;
    }
  }
  return {dx,dz,length};
}

// Sweep a 2 x 4.8 m body through a quarter circle from the aisle into each
// space. This catches corners that a pair of intersecting straight lines misses.
function turn(world,bay,aisle,approach,stall,pavement) {
  const radius=4.8;
  assert.ok(Math.min(approach.length,stall.length)>radius,bay.id);
  near(approach.dx*stall.dx+approach.dz*stall.dz,0,bay.id+" perpendicular entry");
  for(let i=0;i<=18;i++) {
    const a=i*Math.PI/36,c=Math.cos(a),s=Math.sin(a);
    const x=aisle.x+radius*((s-1)*approach.dx+(1-c)*stall.dx);
    const z=aisle.z+radius*((s-1)*approach.dz+(1-c)*stall.dz);
    const angle=Math.atan2(c*approach.dx+s*stall.dx,c*approach.dz+s*stall.dz);
    clear(world,bay,{x,y:aisle.y,z},angle);
    tires(world,bay,{x,y:aisle.y,z},angle,pavement);
  }
}

test("central courts have level supported stalls clear of terrain, traffic and adjacent bays",()=>{
  assert.ok(lots.length && bays.length);
  const land=landSurvey(objects.filter(o=>o.id.startsWith("binational-land-")));
  for(const lot of lots) {
    assert.ok(lot.solid && lot.piece==="garage-apron",lot.id);
    const [x,y,z]=lot.position,[w,h,d]=lot.size;
    const ground=land.footprint(x,z,w,d,lot.yaw);
    assert.ok(ground && ground.high<y+h,lot.id+" terrain "+ground?.high);
  }
  const bounds=bays.map(bay=>{
    assert.ok(!bay.solid && bay.piece==="parking-bay",bay.id);
    const {curb}=centralParkingAccess(bay);
    assert.ok(bay.size[0]>=(curb?2.3:3.5) && bay.size[2]>=(curb?7.5:6.1),bay.id);
    near(Math.sin(bay.yaw*Math.PI/90),0,bay.id+" axis");
    const [x,y,z]=bay.position,[w,,d]=bay.size;
    const [hx,hz]=Math.abs(bay.yaw%180)===90?[d/2,w/2]:[w/2,d/2];
    for(const u of [-hx,hx]) for(const v of [-hz,hz])
      assert.ok(!onLoganCourse([x+u,y+.95,z+v]),bay.id+" on race course");
    return {id:bay.id,x,z,hx,hz};
  });
  for(const [i,a] of bounds.entries()) for(const b of bounds.slice(i+1))
    assert.ok(Math.abs(a.x-b.x)>=a.hx+b.hx-.001 || Math.abs(a.z-b.z)>=a.hz+b.hz-.001,
      a.id+" overlaps "+b.id);
});

test("a full city still leaves supported driveway turns and both curbside through lanes open",async t=>{
  await RAPIER.init();
  const visited=new Set(),curbs=new Set();
  for(const {world,bay} of occupiedStreets()) {
    const {road,mouth,aisle,curb}=centralParkingAccess(bay);
    const p=point(bay.position), angle=bay.yaw*Math.PI/180;
    const floor=support(world,bay,p);
    near(floor.y,p.y,bay.id+" paint height");
    clear(world,bay,p,angle);
    tires(world,bay,p,angle,[floor.id],!curb);
    if(curb) {
      curbs.add(road);
      assert.equal(floor.id,road,bay.id);
      const lanes=graph.lanes.filter(l=>l.road===road);
      assert.equal(lanes.length,2,road);
      parallel(world,bay,p,road,lanes);
      for(const lane of lanes) {
        const {start,end}=lane;
        assert.ok(p.x-bay.size[2]/2>Math.min(start.x,end.x) && p.x+bay.size[2]/2<Math.max(start.x,end.x),bay.id);
        assert.ok(Math.abs(start.z-p.z)>bay.size[0]/2+1.1,bay.id+" through lane");
      }
      continue;
    }
    assert.ok(floor.id.startsWith("sd-lot-"),bay.id+" parked on "+floor.id);
    if(!visited.has(floor.id)) {
      const lot=lots.find(o=>o.id===floor.id);
      const [x,y,z]=lot.position,[w,h,d]=lot.size;
      const volume=new RAPIER.Cuboid(w/2-.01,1.2,d/2-.01);
      const hit=world.intersectionWithShape({x,y:y+h+1.22,z},rotation(lot.yaw*Math.PI/180),volume,
        undefined,undefined,undefined,undefined,c=>!owner(c).startsWith("sd-park-"));
      assert.ok(!hit,lot.id+" intruded on by "+(hit && owner(hit)));
      visited.add(floor.id);
    }
    const entrance=floor.id.replace("sd-lot-","sd-entry-");
    // The Logan Court driveway crosses the shared end cap of the T.
    const pavement=[road,entrance,floor.id];
    if(road==="bin-city-post") pavement.push("bin-city-logan-east","bin-city-logan-west");
    const approach=drive(world,bay,mouth,aisle,pavement,[-2.75,0,2.75]);
    const stall=drive(world,bay,aisle,p,[floor.id],[-.85,0,.85]);
    turn(world,bay,aisle,approach,stall,pavement);
  }
  assert.deepEqual(visited,new Set(lots.map(o=>o.id)));
  assert.deepEqual(curbs,new Set(["bin-city-plaza","bin-city-arcade"]));
  t.diagnostic(bays.length+" parking maneuvers, "+visited.size+" courts, "+curbs.size+" curb streets");
});
