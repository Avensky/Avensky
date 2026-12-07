import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { scenicCourse, scenicRoutes, torreyCoastDrive } from "../previews/scenicDrive.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { windsockSwivel } from "../src/worldBuilder/generation/torreyOverlook.ts";

const {objects} = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url))).authored_layout;
const routes=scenicRoutes(objects);

test("the northbound campus road and westbound scenic spur meet at the same paved junction", () => {
  const main=routes.get("sd-torrey"), spur=routes.get("sd-torrey-scenic");
  const fork=excavationRun(spur.pieces.get(0)).a;
  const junction=objects.find(o=>o.id==="sd-junction-scenicFork");
  const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
  assert.ok(Math.hypot(fork[0]-junction.position[0],fork[2]-junction.position[2])<.03);
  assert.ok([...main.pieces.values()].some(p=>distance(excavationRun(p).b,fork)<.04));
  const journey=torreyCoastDrive(routes,objects);
  assert.ok(journey.length>630 && journey.length<690);
  const end=journey.station(journey.length);
  assert.ok(end.target[0]<end.eye[0]-2 && Math.abs(end.target[2]-end.eye[2]) < 1);
  assert.ok(scenicCourse(spur.pieces).length>100);
  assert.equal(torreyCoastDrive(new Map([["sd-torrey",main]]),objects),undefined);
});

test("the turnout meets the approach grade, supports a resting car and carries its own windsock", () => {
  const turnout=objects.find(o=>o.id==="sd-gliderport-overlook");
  const spur=routes.get("sd-torrey-scenic").pieces,b=excavationRun(spur.get(spur.size-1)).b;
  const yaw=turnout.yaw*Math.PI/180;
  const along=(b[0]-turnout.position[0])*Math.cos(yaw)-(b[2]-turnout.position[2])*Math.sin(yaw);
  const roadTop=turnout.position[1]+turnout.size[1]+along/turnout.size[0]*turnout.parts[0].rise*turnout.size[1];
  assert.ok(Math.abs(roadTop-b[1]) < .02);
  assert.ok(turnout.parts.every(p=>p.solid));
  assert.ok(turnout.position[1] <= landSurvey(objects)(turnout.position[0],turnout.position[2]));
  const pole=windsockSwivel(turnout);
  assert.ok(pole[1]>roadTop+3 && Math.hypot(pole[0]-turnout.position[0],pole[2]-turnout.position[2])<10);
  assert.equal(windsockSwivel({...turnout,parts:turnout.parts.slice(0,2)}),undefined);
});
