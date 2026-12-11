import assert from "node:assert/strict";
import test from "node:test";
import { portCompoundTurn, compoundPortBudget } from "../scripts/ysidro-compound-turn.mjs";

test("opposite quarter circles meet a forward tangent on all three tracks", () => {
  const turn = portCompoundTurn({x:0,z:0},0,{x:40,z:-50},0,20);
  assert.ok(Math.abs(turn.length-(20*Math.PI+10)) < 1e-8);
  for (const offset of [-1.8,0,1.8]) {
    for (const [s,x,z] of [[0,0,offset],[turn.firstEnd,20+offset,-20],
      [turn.straightEnd,20+offset,-30],[turn.length,40,-50+offset]]) {
      const p = turn.at(s,offset);
      assert.ok(Math.hypot(p.x-x,p.z-z) < 1e-8);
    }
  }
  const touching = portCompoundTurn({x:0,z:0},0,{x:40,z:-40},0,20);
  assert.ok(touching && touching.firstEnd === touching.straightEnd);
  assert.equal(portCompoundTurn({x:0,z:0},0,{x:0,z:-20},0,20),null);
});

test("a missing outer edge rejects an otherwise supported departure", () => {
  const points = [];
  points[16] = {x:-1,z:0};
  points[17] = {x:0,z:0};
  points[47] = {x:40,z:-50};
  points[48] = {x:41,z:-50};
  const deck = (x,z) => z >= -5 && z < 1 ? 10 : undefined;
  const report = compoundPortBudget(points,deck,() => 0);
  const edge = report.tracks[2].unsupportedDeparture;
  assert.ok(Math.hypot(edge.x,edge.z-1.8) < 1e-9);
  const center = report.tracks[1];
  assert.equal(center.requiredM,10/0.115);
  assert.ok(center.availableM > 0 && center.marginM < 0);
  assert.equal(center.marginM,center.availableM-center.requiredM);
  const supported = compoundPortBudget(points,(x,z) => z >= -5 ? 1 : undefined,() => 0);
  assert.ok(supported.tracks.every(track => track.marginM > 0));
});
