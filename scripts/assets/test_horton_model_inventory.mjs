import test from "node:test";
import assert from "node:assert/strict";
import { inventory } from "./horton_model_inventory.mjs";

const sha = "a".repeat(64);
const asset = { id:"shop", size:[2,4,2], lods:[{lod:0,url:"/shop.glb",sha256:sha}],
  bounds:{min:[-1,0,-1],max:[1,4,1]}, colliders:[{role:"walls",vertices:[[0,6,4]]}] };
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
