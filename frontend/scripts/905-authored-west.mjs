// Synthetic moving-server clearance test. Each vehicle starts in a fresh world.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {withLayoutMap,parseMapDocument} from "../src/worldBuilder/document/mapDocument.ts";
import {nativeReplay} from "./905-native-runner.mjs";
import {westboundClearanceFixture} from "./905-westbound-clearance-fixture.mjs";

const fixture=await westboundClearanceFixture({authoredLayout:true});
const paths=fixture.vehicles.map(({id,poses})=>[id,poses.map(([x,y,z,yaw])=>[x,y,z,Math.PI/2-yaw])]);
const spawns=["red","blue"].map((team,i)=>({
  id:"spawn-r06-"+team,team,position:paths[i][1][0].slice(0,3),yaw:0,
}));
const map=parseMapDocument(withLayoutMap({
  schema_version:2,map_id:fixture.layout.map_id,sky:"foggy_day",coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},
  cell:[1000,1000],surface:{road_y:0},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
  visuals:[],roads:[],buildings:[],
},{...fixture.layout,spawns}));
const {reports,root}=nativeReplay("junction::authored_west",{map,paths});
console.log(JSON.stringify({fixture:fixture.fixtureId,basis:"synthetic_native_replay",revision:
  execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  fixtureSha256:createHash("sha256").update(JSON.stringify(fixture)).digest("hex"),reports},null,2));
assert.deepEqual(reports.map(r=>r.car),["brz","sierra"]);
for (const r of reports) {
  assert.deepEqual(r.sideCollision,{panelColliders:42,capColliders:6,contactTicks:0});
  assert.equal(r.medianCollision.colliderCount,6);
  assert.equal(r.medianCollision.contactTicks,0);
  assert.ok(r.stationM>=r.targetM && r.maxPathErrorM<=1 && r.nearestAnchorM<=1,r.car+" route");
  assert.ok(r.ticks>0 && r.counts[4]===r.ticks && r.minimumWheelLoadN.every(n=>n>0),r.car+" wheel support");
}
