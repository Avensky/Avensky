// Reproduce the A5 handoff with road modules from a verified #542 revision.
import {wheelTracks} from "../src/worldBuilder/generation/mountain/tracks.ts";
import {terrainFaces} from "../src/worldBuilder/generation/landSurvey.ts";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {contourReader} from "../src/worldBuilder/generation/mountain/corridor.ts";
import {rankProfileCosts} from "../src/worldBuilder/generation/mountain/profileRanking.ts";
import {reviewRankedTracks,reviewSculptTracks} from "../src/worldBuilder/generation/mountain/vehicleReview.ts";

import {sculptPreview,sculptTiles} from "../src/worldBuilder/generation/mountain/sculptPreview.ts";

const files=process.argv.slice(2);
assert.equal(files.length,2,"Supply regionalRoadNetwork.ts and roadClearance.ts from the same checkout");
const [{pathProfile},{crestIntrusion}]=await Promise.all(files.map(file=>import(pathToFileURL(resolve(file)).href)));
const makeTerrain=width=>terrainPatch("synthetic","Synthetic descent",[-width,width].map(z=>
  [[0,1.6,z],[10,1.5,z],[20,0,z]]),"#888888");
const terrain=makeTerrain(2);
const controls=(height,bankDeg=2)=>[
  {design:[0,1.6,0],bankDeg:0},{design:[10,height,0],bankDeg},{design:[20,0,0],bankDeg:0},
];
const ranking=rankProfileCosts([{id:"match",keys:controls(1.5)},{id:"raised",keys:controls(1.54)}],
  {halfCurveM:5,maxGradeChangePerM:.02},.25,contourReader([terrain]),1);
const probes=[
  {id:"low-car",wheelbaseM:2.6,trackWidthM:1.6,clearanceM:.10},
  {id:"truck",wheelbaseM:6,trackWidthM:2,clearanceM:.30},
];
const review=reviewRankedTracks(ranking,probes,.155,{pathProfile,crestIntrusion});
assert.equal(ranking.ranked[0].id,"raised");
assert.equal(review.selected,"match");
const selected=ranking.ranked.find(option=>option.id===review.selected);
const shoulder={halfWidthM:3,shoulderM:2,maxStepM:.5,maxSlope:.25};
const narrow=sculptPreview(selected.cost.profile,[terrain],shoulder);
assert.equal(narrow.kind,"unsurveyed");
const wide=sculptPreview(selected.cost.profile,[makeTerrain(6)],shoulder);
assert.equal(wide.kind,"preview");
const collision=reviewSculptTracks(selected.cost.profile,[wide],probes,.155,{pathProfile,crestIntrusion});
assert.equal(collision.passes,false);
assert.ok(collision.vehicles.every(vehicle=>vehicle.tracks.every(side=>side.grade>.16 && side.marginM>0)));
const revised=rankProfileCosts([{id:"reduced-bank",keys:controls(1.5,.8)}],
  {halfCurveM:5,maxGradeChangePerM:.02},.25,contourReader([terrain]),1).ranked[0];
const revisedSculpt=sculptPreview(revised.cost.profile,[makeTerrain(6)],shoulder);
assert.equal(revisedSculpt.kind,"preview");
const reducedBank=reviewSculptTracks(revised.cost.profile,[revisedSculpt],probes,.155,{pathProfile,crestIntrusion});
assert.equal(reducedBank.passes,true);
// Same assumed arc, terrain and bank in every split. Only tile row limits change.
const ground=terrainPatch("curve-ground","Synthetic sloped plane",[-10,20].map(z=>
  [-10,35].map(x=>[x,2-.08*x,z])),"#888888");
const curve={path:[],banks:[]};
for (let i=0;i<=12;i++) {
  const angle=i*.04,x=50*Math.sin(angle);
  curve.path.push([x,2-.08*x,50*(1-Math.cos(angle))]);
  curve.banks.push(1.5*Math.sin(i*Math.PI/12));
}
const curvedSplits=[64,17,9].map(maxRows=>{
  const sculpt=sculptTiles(curve,[ground],shoulder,maxRows);
  assert.equal(sculpt.kind,"tiles");
  const result=reviewSculptTracks(curve,sculpt.tiles,probes,.08,{pathProfile,crestIntrusion});
  // The first low-car bend lands at design row 5. Recover the same
  // cross-section from the emitted faces after per-tile normalization.
  const first=sculpt.tiles[0],row=5;
  const faceIndex=2*(row*(first.proposed.terrain.columns-1)+first.pavementColumn);
  const [a,,b]=[...terrainFaces([first.proposed])][faceIndex];
  const vertex=wheelTracks(curve,probes[0].trackWidthM)[0].path[1];
  const dx=b[0]-a[0],dz=b[2]-a[2];
  const lengthM=Math.hypot(dx,dz);
  const fraction=((vertex[0]-a[0])*dx+(vertex[2]-a[2])*dz)/(lengthM*lengthM);
  assert.ok(fraction>=0 && fraction<=1,"wheel vertex must project onto the row edge");
  const signedOffsetM=((vertex[0]-a[0])*dz-(vertex[2]-a[2])*dx)/lengthM;
  const firstBend={row,faceIndex,vertex,edge:[a,b],fraction,signedOffsetM};
  return {maxRows,tiles:sculpt.tiles.length,firstBend,...result};
});
assert.deepEqual(curvedSplits.map(run=>run.tiles),[1,4,8]);
for (const run of curvedSplits) {
  assert.equal(run.passes,false);
  for (const vehicle of run.vehicles) for (const side of vehicle.tracks) {
    assert.ok(["short-interval","coverage-gap"].includes(side.issue));
    if (side.issue==="short-interval") assert.ok(side.lengthM>0 && side.lengthM<.001);
  }
}
console.log(JSON.stringify({curvedSplits,basis:"synthetic_assumed_design",maxTrackGrade:.155,...review,collision,reducedBank,
  shoulder:{missingOnNarrow:narrow.missing,wideEarthwork:wide.earthwork}},null,2));
