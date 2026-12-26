import test from "node:test";
import assert from "node:assert/strict";
import { loganSite, sitePlan, legacyHomeFrame, originalApproach } from "../src/game/alpha/loganSite.ts";

test("1:1 marker retains metre dimensions without assigning a road or game height", () => {
  const { x, z, lot, approach } = sitePlan();
  assert.ok(Math.abs(x - 2991.384882) < 1e-6 && Math.abs(z - 1611.136604) < 1e-6);
  assert.ok(Math.abs(lot[2]-lot[0]-41.4528) < 1e-8);
  assert.ok(Math.abs(lot[3]-lot[1]-42.672) < 1e-8);
  assert.equal(approach[1],lot[3]);
  assert.equal(approach[3]-approach[1],17);
  assert.equal(approach[2]-approach[0],8);
  assert.equal(loganSite.roadId,null);
  assert.equal(loganSite.gameY,null);
  assert.equal(loganSite.playable,false);
});

test("legacy test fails closed for new scale, mixed scale, shifted origin or moved road", () => {
  const base = {origin:[-117.163,32.716],bounds:[],horizontalScale:.125,verticalScale:.28};
  assert.ok(legacyHomeFrame(base));
  for (const changes of [{horizontalScale:1},{verticalScale:1},{horizontalScale:1,verticalScale:1},{origin:[0,0]}])
    assert.equal(legacyHomeFrame({...base,...changes}),false);
  const p=[172.68596,2.80619,209.74506], s=[42.80551,.6,9], y=-22.363085;
  assert.ok(originalApproach(p,s,y));
  assert.ok(!originalApproach([p[0]+1,p[1],p[2]],s,y));
  assert.ok(!originalApproach(p,s,y+5));
});
