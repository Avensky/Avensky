import test from "node:test";
import assert from "node:assert/strict";
import { compareHeight, gridSurvey } from "../src/worldBuilder/roads/streetSectionAudit.ts";

const road = {
  position: [100, 7, -20], size: [8, 4, 10], yaw: 90,
  terrain: {traffic:"two-way", columns:2, points:[
    [-.5,0,-.5],[.5,.25,-.5],[-.5,.5,.5],[.5,.5,.5]
  ]}
};
test("rotated grid preserves world coordinates, horizontal span and crossfall", () => {
  assert.deepEqual(gridSurvey(road,1), {
    row:0,column:1,point:[95,8,-24],section:{width:8,rise:1}
  });
  assert.deepEqual(gridSurvey(road,2).point,[105,9,-16]);
  assert.equal(gridSurvey(road,4),undefined);
  assert.equal(gridSurvey(road,-1),undefined);
});
test("trail edges are measured, ordinary ground has no inferred street", () => {
  const terrain = {...road.terrain,traffic:undefined};
  assert.equal(gridSurvey({...road,terrain},0).section,undefined);
  assert.equal(gridSurvey({...road,terrain:{...terrain,trail:true}},0).section.width,8);
});
test("height difference uses signed registration and never assumes missing offsets", () => {
  assert.deepEqual(compareHeight(8,"9.75","-2"),{expected:7.75,residual:.25});
  assert.deepEqual(compareHeight(8,"9","0"),{expected:9,residual:-1});
  for (const invalid of ["", " ", "NaN", "Infinity"]) {
    assert.equal(compareHeight(8,"10",invalid),undefined);
    assert.equal(compareHeight(8,invalid,"0"),undefined);
  }
});
