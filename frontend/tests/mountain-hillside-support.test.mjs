import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {hillsideSupport} from "../scripts/mountain-hillside-support.mjs";

const fixture=JSON.parse(readFileSync(new URL("./fixtures/mountain-synthetic-pavement.json",import.meta.url)));
const review={
  pathProfile:path=>({maxGrade:Math.abs(path.at(-1)[1]-path[0][1])/(path.at(-1)[0]-path[0][0])}),
  crestIntrusion:()=>({intrusionM:0,stationM:0}),
};
test("separate low-car and truck tracks follow the hillside surface despite a level plan",()=>{
  const report=hillsideSupport(fixture,review);
  assert.equal(report.basis,"synthetic");
  assert.equal(report.passes,true);
  for (const vehicle of report.vehicles) {
    assert.equal(vehicle.tracks.length,2);
    for (const track of vehicle.tracks) assert.ok(Math.abs(track.grade-.08)<1e-6);
  }
});
test("wheel support stops at a missing strip without bridging the survey gap",()=>{
  const [rows]=fixture.strips;
  const next=rows.slice(1).map(row=>row.map(([x,y,z])=>[x+.25,y,z]));
  const report=hillsideSupport({...fixture,strips:[rows.slice(0,2),next]},review);
  assert.equal(report.passes,false);
  for (const v of report.vehicles) for (const t of v.tracks) assert.equal(t.issue,"coverage-gap");
});
test("bare earth, unknown datum, missing observations and design-only inputs cannot establish pavement support",()=>{
  for (const override of [{surface:"bare-earth"},{datum:""},{strips:[]},{strips:[[[[0,0,0]],[]]]},{basis:"design"}])
    assert.throws(()=>hillsideSupport({...fixture,...override},review));
});

test("a dropped intermediate row cannot become a ten metre pavement chord",()=>{
  const [[start,,end]]=fixture.strips;
  assert.throws(()=>hillsideSupport({...fixture,strips:[[start,end]]},review),/spacing outside coverage/);
});
