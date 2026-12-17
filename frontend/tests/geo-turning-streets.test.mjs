import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { driveLane, pilotCourse, previewStep, startPilot } from "../src/navigation/lanes/lanePilot.ts";
import { emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { controlledApproach, streetControls, yieldSignPiece } from "../src/worldBuilder/roads/streetControls.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const blank=()=>emptyLayout("street_ends");
const layout=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url))).authored_layout;
const map=buildDrivingMap(layout.objects);
const byId=new Map(layout.objects.map(o=>[o.id,o]));
function roadIndex(id,forward) {
  return map.lanes.findIndex(l=>l.road===id && (!forward || forward(l)));
}
const west="sd-valley-parkway-road-4";
const start=roadIndex(west,l=>l.start.x<l.end.x);
const home=roadIndex(west,l=>l.start.x>l.end.x);

test("editor placement and save preserve one-way curvature, priority, full pavement and rotation",()=>{
  for(const kind of ["roundabout","cul-de-sac"]) {
    const {layout:placed}=placeSceneKit(blank(),kind,null,[85,5,-20],79);
    const copy=parseLayoutText(layoutJSON(placed));
    const graph=buildDrivingMap(copy.objects);
    const ring=copy.objects.find(o=>o.name===(kind==="roundabout"?"Neighborhood roundabout":"Residential turning bulb"));
    const lanes=graph.lanes.filter(l=>l.road===ring.id);
    assert.ok(lanes.length>=12);
    for(const l of lanes) {
      const a=graph.junctions[l.from],b=graph.junctions[l.to];
      assert.ok((a.x-85)*(b.z+20)-(a.z+20)*(b.x-85)<0,"circulation must be counterclockwise");
    }
    assert.ok(lanes.every(l=>l.next.some(i=>graph.lanes[i].road===ring.id)));
    const signs=copy.objects.filter(o=>o.piece===yieldSignPiece.id).flatMap(streetControls);
    assert.equal(signs.length,kind==="roundabout"?3:0);
    for (const sign of signs) {
      const [dx,dz]=sign.inbound, [x,y,z]=sign.stopLine;
      assert.equal(sign.rule,"yield");
      assert.ok(dx*(sign.anchor[2]-z)-dz*(sign.anchor[0]-x)>3.55,"sign is on driver's right");
      assert.ok(Math.abs(y+2.45-sign.anchor[1])<.03);
      assert.equal(controlledApproach(signs,[x-dx*6,y,z-dz*6],[dx,dz],0)?.control,sign);
      assert.equal(controlledApproach([sign],[x+dx*5,y,z+dz*5],[-dx,-dz],9),undefined);
    }
    const yielding=graph.lanes.filter(l=>l.yieldTo!==undefined);
    assert.equal(yielding.length,kind==="roundabout"?3:0);
    for(const l of yielding) {
      assert.equal(l.yieldTo.length,1);
      assert.equal(graph.lanes[l.yieldTo[0]].road,ring.id);
      assert.equal(graph.lanes[l.yieldTo[0]].to,l.to);
    }
  }
});

test("magnet placement joins either entire kit to both lanes of a real street profile", () => {
  const twoLane=roadProfile("section-street-2");
  const road=makePieceObject(twoLane.piece,"existing-road","Existing street",[0,0,0],0);
  for (const [kind,radius] of [["roundabout",32],["cul-de-sac",20]]) {
    const base={...blank(),objects:[road]};
    const z=18+radius;
    const { layout: placed }=placeSceneKit(base,kind,null,[1.2,.5,z+.7],-88,3);
    const collection=placed.objects.slice(1);
    const circle=collection.find(o => o.name === (kind==="roundabout"?"Neighborhood roundabout":"Residential turning bulb"));
    assert.ok(Math.abs(circle.position[0])<.001 && Math.abs(circle.position[2]-z)<.001);
    assert.ok(Math.abs(circle.position[1]-twoLane.pavement)<.001);
    const graph=buildDrivingMap(placed.objects);
    const outbound=graph.lanes.findIndex(l=>l.road===road.id && l.end.z>l.start.z);
    const inbound=graph.lanes.findIndex(l=>l.road===road.id && l.end.z<l.start.z);
    const goal=graph.lanes.findIndex(l=>l.road===circle.id);
    assert.ok(lanePath(graph,{lane:outbound,t:0},{lane:goal,t:0}));
    assert.ok(lanePath(graph,{lane:goal,t:0},{lane:inbound,t:1}));
    const unconnected=placeSceneKit(base,kind,null,[1.2,4,z+.7],-88,3).layout;
    assert.equal(unconnected.objects.find(o=>o.id===circle.id).position[1],4);
  }
});

test("both cul-de-sacs accept a continuous forward U-turn and return via the correct side of the island",async()=>{
  await RAPIER.init();
  const world=makeWorld(layout);
  try{
    const substrate=landSurvey(layout.objects.filter(o=>o.terrain && !o.terrain.traffic));
    for(const sign of layout.objects.filter(o=>o.piece===yieldSignPiece.id)) {
      const [x,y,z]=sign.position;
      const ground=substrate(x,z);
      const post=sign.parts[0];
      assert.ok(ground>=y+(post.position[1]-post.size[1]/2)*sign.size[1] && ground<=y+.12,sign.id+" grounded post");
      const control=streetControls(sign)[0];
      const [dx,dz]=control.inbound, [lx,ly,lz]=control.stopLine;
      const pose={x:lx,y:ly+1.12,z:lz};
      const yaw=Math.atan2(dx,dz)/2;
      assert.ok(!world.intersectionWithShape(pose,{x:0,y:Math.sin(yaw),z:0,w:Math.cos(yaw)},new RAPIER.Cuboid(1.18,1.04,2.25)),sign.id+" clear entry lane");
    }
    for(const court of ["sd-valley-court","sd-valley-gardens"]) {
      const middle=roadIndex(court+"-circle",l=>l.start.x>byId.get(court+"-circle").position[0]);
      const out=lanePath(map,{lane:start,t:0},{lane:middle,t:0});
      const back=lanePath(map,{lane:middle,t:0},{lane:home,t:1});
      assert.ok(out && back,court+" must join the boulevard in both directions");
      const route=[...out,...back.slice(1)];
      const points=routePoints(map,route,map.lanes[start].start,map.lanes[home].end);
      const path=pilotCourse({points});
      assert.ok(route.some(i=>map.lanes[i].road===court+"-enter-180"));
      assert.ok(route.some(i=>map.lanes[i].road===court+"-exit-180"));
      assert.ok(path.length>140);
      const car = startPilot(path);
      let metres = 0, finished = false;
      for (let tick = 0; tick < 120 * 60; tick++) {
        const control = driveLane(path, car, metres);
        metres = control.metres;
        if (control.finished) {
          finished = true;
          break;
        }
        previewStep(car, control, 1 / 60);
        if (tick % 3) continue;
        const dx = Math.sin(car.yaw), dz = Math.cos(car.yaw), y = path.sample(metres).y;
        for(const [axle,track] of [[1.38,.84],[-1.22,.89]]) for(const side of [-track,track]){
          const ray=new RAPIER.Ray({x:car.x+dx*axle-dz*side,y:y+1.2,z:car.z+dz*axle+dx*side},{x:0,y:-1,z:0});
          const hit = world.castRayAndGetNormal(ray, 1.5, true);
          const id = hit?.collider.parent().userData.id;
          assert.ok(hit && (byId.get(id)?.terrain?.traffic || id.startsWith("sd-valley-parkway-road-")),
            "stock BRZ wheel lost the pavement at "+court+" "+metres.toFixed(2)+" on "+id);
          assert.ok(Math.abs(hit.toi-1.2)<.055 && hit.normal.y>.96);
        }
      }
      assert.ok(finished, court+" must drive all the way back to the parkway");
    }
  }finally {world.free();}
});
