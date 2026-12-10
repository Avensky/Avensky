import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fixture } from "../../scripts/validation/coastal-shoulders.mjs";
import { coverage, measureApproaches } from "../../scripts/validation/coastal-approaches.mjs";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";

const sample = () => JSON.parse(readFileSync(fixture)).authored_layout.objects;
const harbor = objects => objects.find(o => o.id === "u4-coastal-road-harbor");

test("measured approach edges keep their length, support, and curb separation", () => {
  const report = measureApproaches(sample());
  assert.deepEqual(report.map(e => [e.id,e.side]), ["harbor","hillside"].flatMap(name =>
    ["left","right"].map(side => ["u4-coastal-road-"+name,side])));
  for (const edge of report) {
    const evidence = JSON.stringify(edge);
    assert.ok(Math.abs(edge.lengthM-96)<.001 && edge.spacingM<=.25, evidence);
    assert.ok(Math.abs(edge.worstStep.stepM)<=.201, evidence);
    assert.ok(edge.worstGap.gapM<=.0174, evidence);
    assert.ok(edge.asphaltGaps.every(g=>g.lengthM<=.0002), evidence);
    // The right curb starts about 50 mm downstream. Do not extend this
    // exception to an interruption inside the road or to the other curb.
    for (const gap of edge.curbGaps) {
      const limit = edge.side==="right" && gap.stationM===0 ? .0501 : .0001;
      assert.ok(gap.lengthM<=limit, evidence);
    }
  }
});

test("coverage finds substation breaks and clips projections to both endpoints", () => {
  const tri = (lo,hi) => [[0,0,lo],[1,0,hi],[1,0,lo]];
  assert.deepEqual(coverage([tri(5,8),tri(-3,2),tri(1,4),tri(7,12)],0,10),
    [{stationM:4,lengthM:1}]);
  assert.deepEqual(coverage([tri(2,9)],0,10),[{stationM:0,lengthM:2},{stationM:9,lengthM:1}]);
  assert.deepEqual(coverage([],0,10),[{stationM:0,lengthM:10}]);
});

test("stale assets, disabled collisions and missing support cannot yield an empty pass", () => {
  for (const [change, error] of [
    [o => {o.solid=false;}, /active measured/],
    [o => {o.road.collision.curbs=false;}, /Inactive collider left-curb/],
    [o => {o.road.collision.surface=false;}, /Inactive collider surface/],
    [o => {o.road.variant.right=false;}, /Inactive collider right-curb/],
    [o => {o.road.source_sha256="0".repeat(64);}, /revision/],
    [o => {o.size[0]=0;}, /transform/],
  ]) {
    const objects=sample();
    change(harbor(objects));
    assert.throws(()=>measureApproaches(objects),error);
  }
  const roads=sample().filter(o=>o.road);
  assert.throws(()=>measureApproaches(roads), /Missing terrain support/);
  assert.throws(()=>measureApproaches([...roads,harbor(roads)]), /one active measured/);
});

test("a rotated, scaled synthetic approach preserves the sign of a raised bank", () => {
  const roads=sample().filter(o=>o.road);
  const road=harbor(roads);
  road.position=[0,5,0];
  road.yaw=0;
  road.size[0]*=2;
  road.size[2]*=.5;
  const ground=terrainPatch("ground","Synthetic",[
    [[-350,6,-100],[350,6,-100]],[[-350,6,100],[350,6,100]],
  ],"#555555");
  const [left,right]=measureApproaches([...roads,ground]);
  assert.ok(Math.abs(left.lengthM-48)<.001);
  assert.equal(left.worstStep.stepM,-1);
  assert.ok(left.worstStep.x < -8 && right.worstStep.x > 8);
  assert.ok(left.worstGap.gapM>.034 && left.worstGap.gapM<.035);
});

test("support ending at the asphalt cannot conceal an unsupported curb gap", () => {
  const roads=sample().filter(o=>o.road);
  const ground=terrainPatch("ground","Synthetic",[
    [[-350,5,-44.252],[350,5,-44.252]],[[-350,5,100],[350,5,100]],
  ],"#555555");
  assert.throws(()=>measureApproaches([...roads,ground]), /Unsupported curb gap.*harbor/);
});
