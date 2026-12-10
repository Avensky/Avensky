import assert from "node:assert/strict";
import test from "node:test";
import { replayCanopyGroups, splitProbe } from "./canopy_lifetime.mjs";
import { portableStandCost } from "./portable_canopy_cost.mjs";

const tree = level => ({level, ...portableStandCost("stage-tree-pine-2",level,1,true)});

test("same-level owners keep the canopy alive through unload and return", () => {
  const items = [-1,0,1].map((x,i) => ({
    id:"tree-"+i, piece:"stage-tree-pine-2", position:[x,0,0], size:[3,10,3]
  }));
  const frames = splitProbe(items,[0,3.5,0],"touch");
  const bytes = tree("middle").geometryBytes;
  assert.deepEqual(frames.map(f=>f.instances),[1,3,2,3,1,0]);
  assert.deepEqual(frames.map(f=>f.matrixBytes),[64,192,128,192,64,0]);
  assert.deepEqual(frames.map(f=>f.disposed),[0,0,0,0,0,1]);
  assert.deepEqual(frames.map(f=>f.sharedBytes),[bytes,bytes,bytes,bytes,bytes,0]);
  assert.equal(frames[1].componentBytes,2*bytes);
  assert.equal(frames.at(-1).created,1);
});

test("independent levels release on last use and remount after complete teardown", () => {
  const middle = tree("middle"), coarse = tree("coarse");
  const groups = new Map([["a",[middle,middle,coarse]], ["b",[coarse]]]);
  const frames = replayCanopyGroups(groups, [
    ["load","a"],["load","b"],["unload","a"],["unload","b"],["load","b"],["unload","b"]
  ]);
  assert.equal(frames[0].sharedBytes,middle.geometryBytes+coarse.geometryBytes);
  assert.equal(frames[2].sharedBytes,coarse.geometryBytes);
  assert.deepEqual(frames.map(f=>f.disposed),[0,0,1,2,2,3]);
  assert.equal(frames.at(-1).created,3);
});

test("stale geometry evidence and invalid group lifetimes fail the audit", () => {
  const groups = new Map([["a",[tree("middle")]]]);
  const load = ["load","a"], unload = ["unload","a"];
  assert.throws(()=>replayCanopyGroups(groups,[load,load]),/Invalid group load/);
  assert.throws(()=>replayCanopyGroups(groups,[unload]),/not mounted/);
  assert.throws(()=>replayCanopyGroups(groups,[load]),/Incomplete/);
  for (const patch of [{digest:"changed"},{geometryBytes:0}]) {
    groups.set("a",[{...tree("middle"),...patch}]);
    assert.throws(()=>replayCanopyGroups(groups,[load,unload]),/mismatch/);
  }
});
