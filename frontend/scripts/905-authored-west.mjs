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
const strikeControl=process.argv.includes("--strike-control");
const chord="bi-i5-1-0-edge-0-out";
let layout=fixture.layout;
if (strikeControl) {
  // Move one original chord across the BRZ guide at the shared turn.
  const poses=fixture.vehicles[0].poses;
  const distance=p=>Math.hypot(p[0]-1074.93,p[2]-2072.41);
  const anchor=poses.reduce((best,p)=>distance(p)<distance(best)?p:best);
  assert.ok(distance(anchor)<.5);
  assert.equal(layout.objects.filter(o=>o.id===chord && o.piece==="highway-guardrail").length,1);
  layout={...layout,objects:layout.objects.map(o=>o.id===chord?
    {...o,position:anchor.slice(0,3),yaw:-90-anchor[3]*180/Math.PI}:o)};
}
const map=parseMapDocument(withLayoutMap({
  schema_version:2,map_id:fixture.layout.map_id,sky:"foggy_day",coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},
  cell:[1000,1000],surface:{road_y:0},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
  visuals:[],roads:[],buildings:[],
},{...layout,spawns}));
const input={map,paths};
if (process.argv.includes("--export-input")) {
  // Preserve the exact bytes consumed by the Rust replay, including its spawn and heading convention.
  process.stdout.write(JSON.stringify(input));
} else {
  const {reports,root}=nativeReplay("junction::authored_west",input);
  console.log(JSON.stringify({fixture:fixture.fixtureId,basis:"synthetic_native_replay",revision:
    execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
    strikeControl,replayInputSha256:createHash("sha256").update(JSON.stringify(input)).digest("hex"),
    fixtureSha256:createHash("sha256").update(JSON.stringify(fixture)).digest("hex"),reports},null,2));
  assert.deepEqual(reports.map(r=>r.car),["brz","sierra"]);
  for (const r of reports) {
    assert.equal(r.sideCollision.panelColliders,42);
    assert.equal(r.sideCollision.capColliders,6);
    if (strikeControl) {
      assert.ok(r.sideCollision.contactTicks>0,r.car+" must strike a side rail");
      assert.ok(r.sideCollision.firstId?.startsWith("@"+chord+":"),r.car+" must strike the moved chord");
      continue;
    }
    assert.equal(r.sideCollision.contactTicks,0);
    assert.equal(r.sideCollision.firstId,null);
    assert.equal(r.medianCollision.colliderCount,6);
    assert.equal(r.medianCollision.contactTicks,0);
    assert.ok(r.stationM>=r.targetM && r.maxPathErrorM<=1 && r.nearestAnchorM<=1,r.car+" route");
    assert.ok(r.ticks>0 && r.counts[4]===r.ticks && r.minimumWheelLoadN.every(n=>n>0),r.car+" wheel support");
  }
}
