// Rebuild a portable offline geometry fixture from the same candidates as R06.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {binationalRoads} from "../src/worldBuilder/roads/binationalRoads.ts";
import {landSurvey} from "../src/worldBuilder/generation/landSurvey.ts";
import {apronSurfaces,apronTrial} from "./905-apron-trial.mjs";
import {westboundTurn} from "./905-departure.mjs";
import {railTrial,clearSharedFit} from "./905-rail-trial.mjs";

export async function westboundClearanceFixture() {
  const roads=["bi-sr905-0","bi-i5-905-ramp-0","bi-i5-0-1"];
  const built=binationalRoads();
  const {trials}=await apronTrial(built);
  const trial=trials.find(t=>t.keepWest && t.fraction===.52);
  const pavement=new Map(built.objects.filter(o=>o.solid && o.terrain?.traffic).map(o=>[o.id,o]));
  const surfaces=apronSurfaces(pavement,"bi-sr905-west-0",trial.keepWest,trial.fraction);
  const turn=westboundTurn(trial,surfaces,roads,8,.1);
  const support=turn.owners.map(id=>surfaces.get(id));
  assert.ok(!turn.owners.includes(roads[1]),"connector shares west pavement");
  const height=landSurvey(support);
  const vehicles=turn.paths.map(({id,halfLength,halfWidth,frontZ,poses})=>({
    id,halfLength,halfWidth,
    // x, pavement y under chassis center, z, body yaw radians from +X toward +Z
    poses:poses.map(({front,yaw})=>{
      const x=front.x-frontZ*Math.cos(yaw), z=front.z-frontZ*Math.sin(yaw);
      const y=height(x,z);
      assert.ok(Number.isFinite(y),"missing center support");
      return [x,y,z,yaw];
    }),
  }));
  const fitted=[],intactMedians=[];
  const {alternatives}=await railTrial(built,(keepWest,opened,intact,kind)=>{
    if (!keepWest) return;
    fitted.push(...opened);
    if (kind==="median") intactMedians.push(...intact);
  });
  assert.ok(clearSharedFit(alternatives.find(a=>a.keepWest).shared));
  return {schemaVersion:1,fixtureId:"r06-sr905-west-to-i5-south",basis:"synthetic_offline_geometry",
    coordinateSystem:{units:"meters",up:"+Y",pose:["centerX","pavementY","centerZ","yawRadiansFromPositiveXTowardPositiveZ"]},
    keepWest:true,apronFraction:trial.fraction,radiusM:turn.radiusM,maximumStepM:.1,
    roads,support,fitted,intactMedians,vehicles};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const fixture=await westboundClearanceFixture();
  const revision=execFileSync("git",["rev-parse","HEAD"],{cwd:fileURLToPath(new URL("../../",import.meta.url)),encoding:"utf8"}).trim();
  console.log(JSON.stringify({revision,sha256:createHash("sha256").update(JSON.stringify(fixture)).digest("hex"),fixture}));
}
