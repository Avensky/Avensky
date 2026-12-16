import test from "node:test";
import assert from "node:assert/strict";
import { inventory, selectHortonCells } from "./horton_model_inventory.mjs";

const sha = "a".repeat(64);
const asset = { id:"shop", size:[2,4,2], lods:[{lod:0,url:"/shop.glb",sha256:sha}],
  bounds:{min:[-1,0,-1],max:[1,4,1]}, colliders:[{role:"walls",
    vertices:[[0,6,4],[0,5,4],[1,5,4]],indices:[[0,1,2]]}] };
const shop = id => ({id, size:[2,8,2], position:[510,3,-4], yaw:90, parts:[], solid:true,
  model:{asset:"shop",source_sha256:sha,visible:{walls:true},collision:{walls:true}}});

test("two independent shop placements share the visual and collision definition", () => {
  const a = shop("a"), b = shop("b");
  b.model.visible.walls = false;
  const original = structuredClone([a,b]);
  const r = inventory([a,b],[asset],[]);
  assert.equal(r.uniqueVisualDigests,1);
  assert.equal(r.resources[0].placements,2);
  assert.deepEqual(r.resources[0].placementIds,["a","b"]);
  assert.match(r.resources[0].revisionPairSha256,/^[0-9a-f]{64}$/);
  assert.equal(r.resources[0].listedInU4Registry,false);
  assert.deepEqual(r.placements.map(p => p.enabledColliderTriangles), [1,0]);
  assert.equal(inventory([{...a,solid:false}], [asset], []).placements[0].enabledColliderTriangles, 0);
  assert.deepEqual(r.placements.map(p => [p.id,p.bounds.max[0],p.bounds.max[1],p.maxCell]),
    [["a",514,15,[1,-1]],["b",511,11,[0,-1]]]);
  assert.deepEqual([a,b],original);
});

test("collision definition changes remain detectable with unchanged LOD0 bytes", () => {
  const changed = structuredClone(asset);
  changed.colliders[0].vertices[0][1] += 1;
  const [a,b] = [asset,changed].map(row => inventory([shop("a")],[row],[]).resources[0]);
  assert.equal(a.visualSha256,b.visualSha256);
  assert.notEqual(a.collisionDefinitionSha256,b.collisionDefinitionSha256);
  assert.notEqual(a.revisionPairSha256,b.revisionPairSha256);
});

test("mismatched visual revisions, duplicate identities and extra geometry require review", () => {
  const a = shop("a"), bad = structuredClone(a);
  bad.model.source_sha256 = "b".repeat(64);
  assert.throws(() => inventory([bad],[asset],[]),/revision differ/);
  assert.throws(() => inventory([a,a],[asset],[]),/duplicate placement/);
  assert.throws(() => inventory([{...a,parts:[{}]}],[asset],[]),/additional authored parts/);
});

test("Horton sector readers share definitions and retain individual boundary placements", () => {
  const crossing = shop("crossing"), west = shop("west"), east = shop("east");
  west.position[0] = 480;
  east.position[0] = 540;
  east.model.collision.walls = false;
  const all = inventory([crossing,west,east], [asset], []);
  const original = structuredClone(all);
  const both = selectHortonCells(all, [[1,-1],[0,-1],[1,-1]]);
  assert.deepEqual(both.readerCells, [
    {cell:[0,-1], placementIds:["crossing","west"]},
    {cell:[1,-1], placementIds:["crossing","east"]},
  ]);
  assert.deepEqual(both.placements.map(p => p.id), ["crossing","west","east"]);
  assert.equal(both.placements[2].collision.walls, false);
  assert.equal(both.resources.length, 1);
  assert.equal(both.resources[0].placements, 3);
  assert.equal(both.uniqueVisualDigests, 1);
  assert.equal(both.enabledColliderTriangles, 2);
  const remaining = selectHortonCells(all, [[1,-1]]);
  assert.deepEqual(remaining.resources[0].placementIds, ["crossing","east"]);
  assert.equal(remaining.resources[0].revisionPairSha256, all.resources[0].revisionPairSha256);
  assert.equal(remaining.enabledColliderTriangles, 1);
  for (const cells of [[], [[99,-99]]]) {
    const empty = selectHortonCells(all, cells);
    assert.deepEqual(empty.placements, []);
    assert.deepEqual(empty.resources, []);
    assert.equal(empty.uniqueVisualDigests, 0);
    assert.equal(empty.enabledColliderTriangles, 0);
  }
  assert.deepEqual(all, original);
  assert.throws(() => selectHortonCells(all, [[0,0.5]]), /sector cell/);
});
