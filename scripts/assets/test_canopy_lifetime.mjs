import assert from "node:assert/strict";
import test from "node:test";
import { deliveryProbe, replayCanopyGroups, splitProbe } from "./canopy_lifetime.mjs";
import { portableStandCost } from "./portable_canopy_cost.mjs";

const tree = level => ({level, ...portableStandCost("stage-tree-pine-2",level,1,true)});

function boundaryTrees() {
  return [-1,0,1].map((x,i) => ({
    id:"tree-"+i, piece:"stage-tree-pine-2", position:[x,0,0], size:[3,10,3]
  }));
}

test("same-level owners keep the canopy alive through unload and return", () => {
  const items = boundaryTrees();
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

test("a ready stand releases only its own fallback while a neighbor retries", () => {
  const middle = tree("middle");
  const groups = new Map([["west",[middle,middle]],["east",[middle]]]);
  const frames = replayCanopyGroups(groups, [
    ["load","west"],["load","east"],
    ["request","west","w",0],["request","east","e",0],
    ["ready","west","w"],["failed","east","e"],
    ["unload","west"],["request","east","retry",0],["ready","east","retry"],
    ["unload","east"]
  ]);
  assert.deepEqual(frames.map(f=>f.instances),[2,3,3,3,2,2,1,1,0,0]);
  assert.deepEqual(frames.map(f=>f.matrixBytes),frames.map(f=>f.instances*64));
  assert.deepEqual(frames.map(f=>f.disposed),[0,0,0,0,0,0,0,0,1,1]);
  assert.equal(frames[4].sharedBytes,middle.geometryBytes);
  assert.equal(frames[5].servedInstances,1);
  assert.equal(frames[8].servedInstances,1);
  assert.equal(frames[9].servedInstances,0);
});

test("late callbacks cannot change a remounted stand or displace a newer request", () => {
  const groups = new Map([["a",[tree("coarse")]]]);
  const frames = replayCanopyGroups(groups, [
    ["load","a"],["request","a","old",0],["unload","a"],["load","a"],
    ["request","a","slow",0],["request","a","new",0],
    ["ready","a","old"],["ready","a","new"],["failed","a","slow"],["unload","a"]
  ]);
  assert.equal(frames[6].stale,true);
  assert.equal(frames[6].instances,1);
  assert.equal(frames[7].servedInstances,1);
  assert.equal(frames[8].stale,true);
  assert.equal(frames[8].instances,0);
  assert.equal(frames.at(-1).disposed,2);
});

test("unmatched callbacks, absent slots and missing delivery outcomes fail the replay", () => {
  const groups = new Map([["a",[tree("middle")]]]);
  const load = ["load","a"], unload = ["unload","a"], request = ["request","a","x",0];
  for (const steps of [
    [["ready","a","x"]], [load,["request","a","x",1]], [load,request,request],
    [load,request,["failed","b","x"]], [load,request,unload],
    [load,request,["ready","a","x"],["request","a","y",0]]
  ]) assert.throws(()=>replayCanopyGroups(groups,steps),/request|callback|Incomplete/);
});

test("a delivery probe keeps full coverage and ignores the previous mount's failure", () => {
  const items = boundaryTrees();
  for (const mode of ["desktop","touch","low"]) {
    const {frames} = deliveryProbe(items,[0,3.5,0],mode);
    assert.deepEqual(frames.map(f=>f.instances+f.servedInstances),[1,3,3,3,3,3,3,1,3,3,3,3,2,0]);
    assert.equal(frames[5].sharedBytes,frames[1].sharedBytes);
    assert.equal(frames[5].instances,2);
    assert.equal(frames[10].sharedBytes,0);
    assert.equal(frames[11].stale,true);
    assert.equal(frames[11].servedInstances,3);
    assert.equal(frames.at(-1).created,frames.at(-1).disposed);
  }
});

test("a shared atlas failure leaves pending stands on procedural coverage and served ones alone",()=>{
  const stands = new Map([["west",[tree("middle")]],["east",[tree("middle"),tree("middle")]]]);
  const frames = replayCanopyGroups(stands,[
    ["load","west"],["load","east"],["request","west","w",0],["ready","west","w"],
    ["request","east","old",0],["atlas","failed"],["failed","east","old"],
    ["request","east","retry",0],["ready","east","retry"],["atlas","pending"],
    ["atlas","ready"],["atlas","ready"],["unload","east"],["unload","west"]
  ]);
  assert.deepEqual(frames.slice(4,12).map(f=>[
    f.instances,f.servedInstances,f.placeholderInstances,f.pendingInstances
  ]),[
    [2,1,0,1],[0,1,2,1],[0,1,2,0],[0,1,2,1],
    [0,2,1,0],[0,2,1,0],[1,2,0,0],[1,2,0,0]
  ]);
  for (const f of frames.slice(5,10)) {
    assert.equal(f.sharedBytes+f.componentBytes+f.matrixBytes,0);
    assert.equal(f.created,1);
    assert.equal(f.disposed,1);
  }
  assert.equal(frames[10].sharedBytes,tree("middle").geometryBytes);
  assert.equal(frames[11].created,2);
  assert.equal(frames.at(-1).disposed,2);
});

test("cold placeholders discard late success after remount and count only the latest request",()=>{
  const groups = new Map([["a",[tree("close")]]]);
  const frames = replayCanopyGroups(groups,[
    ["atlas","pending"],["load","a"],["request","a","old",0],["unload","a"],
    ["load","a"],["request","a","slow",0],["request","a","new",0],
    ["ready","a","old"],["ready","a","slow"],["atlas","failed"],
    ["ready","a","new"],["atlas","ready"],["unload","a"]
  ]);
  for (const f of frames.slice(7,9)) {
    assert.equal(f.stale,true);
    assert.equal(f.placeholderInstances,1);
    assert.equal(f.pendingInstances,1);
  }
  assert.equal(frames[11].servedInstances,1);
  assert.ok(frames.every(f=>f.created===0));
  assert.throws(()=>replayCanopyGroups(groups,[["atlas","unknown"]]),/Invalid atlas/);
});

test("atlas recovery never double counts trees during the two-group delivery probe",()=>{
  for (const mode of ["desktop","touch","low"]) {
    const {frames} = deliveryProbe(boundaryTrees(),[0,3.5,0],mode,true);
    assert.deepEqual(frames.map(f=>f.instances+f.servedInstances+f.placeholderInstances),
      [1,3,3,3,3,3,3,3,1,3,3,3,3,3,3,2,0]);
    assert.equal(frames[5].pendingInstances,2);
    assert.equal(frames[5].placeholderInstances,2);
    assert.equal(frames[14].stale,true);
    assert.equal(frames[14].servedInstances,3);
    assert.equal(frames.at(-1).created,frames.at(-1).disposed);
  }
});
