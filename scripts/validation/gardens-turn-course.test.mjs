import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pilotCourse,driveLane,startPilot} from "../../frontend/src/navigation/lanes/lanePilot.ts";
import {gardensTurnCourse} from "./gardens-turn-course.mjs";

test("open and ring-1 closure share the same elevated Gardens entry, turn and eight metre exit",()=>{
  const file=new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url);
  const world=JSON.parse(readFileSync(file));
  const before=JSON.stringify(world);
  const result=gardensTurnCourse(world), course=pilotCourse({points:result.points});
  assert.equal(JSON.stringify(world),before);
  assert.equal(result.removed,"inner-viaduct-ring-1");
  assert.ok(result.lengthM>44 && result.lengthM<45);
  assert.ok(Math.abs(course.spans.at(-1).length-8)<1e-6);
  assert.equal(driveLane(course,startPilot(course),0).metres,0);
  const end=course.spans.at(-1).b;
  assert.ok(driveLane(course,{x:end.x,z:end.z,yaw:0,speed:0},course.length-1).finished);
  const panel=world.authored_layout.objects.find(o=>o.id===result.removed);
  panel.solid=false;
  assert.throws(()=>gardensTurnCourse(world),/ring-1 collider/);
  panel.solid=true;
  world.authored_layout.objects.find(o=>o.id===result.to).solid=false;
  assert.throws(()=>gardensTurnCourse(world));
});
