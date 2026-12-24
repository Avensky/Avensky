import assert from "node:assert/strict";
import test from "node:test";
import {terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {detourJoins} from "../scripts/ysidro-detour-joins.mjs";

const lanes = [{road:"a", next:[1]}, {road:"b", next:[]}];
const point = (x,y) => ({x,y,z:0});
function ribbon(id, start, end, y) {
  const rows = [start,end].map(x => [[x,y,-1],[x,y,1]]);
  return terrainPatch(id,id,rows,"#555","terrain-grid","firm");
}
function inspect(a,b,y=3) {
  const meshes = {a,b};
  return detourJoins({lanes}, [0,1], id => meshes[id], () => [point(0,y),point(1,y)])[0];
}

test("a lower participating road supports its GPS level underneath another deck", () => {
  const result = inspect(ribbon("a",0,1,6), ribbon("b",0,1,3));
  assert.deepEqual([result.samples,result.missing,result.heightMismatch,result.firstMissing], [5,0,0,null]);
});

test("a gap and a different sampled height have separate counts", () => {
  const result = inspect(ribbon("a",0,0.25,3), ribbon("b",0.75,1,6));
  assert.deepEqual([result.samples,result.missing,result.heightMismatch], [5,1,2]);
  assert.deepEqual(result.firstHeightMismatch, {x:0.75,y:3,z:0,heights:[null,6]});
  assert.deepEqual(result.firstMissing, {x:0.5,y:3,z:0});
});

test("unsupported shape families remain unmeasured", () => {
  const result = inspect(ribbon("a",0,1,3), {solid:true,piece:"straight"});
  assert.equal(result.status,"unmeasured shape");
  assert.equal(result.samples,undefined);
});
