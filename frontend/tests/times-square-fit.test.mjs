import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Ray, Vector3 } from "three";

const pack = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/models/times-square.json", import.meta.url)));
const originFor = new Map(pack.placements.map(({asset, position}) => [asset, position]));
const assetFor = new Map(pack.assets.map(asset => [asset.id, asset]));

// Survey points independently raycast against the original GLB after its authored
// node transforms, center-bottom anchor and 8.5× world fit.
function contact(assetId, start, direction) {
  const asset = assetFor.get("times-square-" + assetId);
  const origin = new Vector3(...originFor.get(asset.id));
  const ray = new Ray(new Vector3(...start).sub(origin), new Vector3(...direction));
  const hit = new Vector3();
  let nearest = Infinity;
  for (const mesh of asset.colliders) {
    const vertices = mesh.vertices.map(p => new Vector3(...p));
    for (const [a,b,c] of mesh.indices) {
      if (ray.intersectTriangle(vertices[a], vertices[b], vertices[c], false, hit)) {
        nearest = Math.min(nearest, hit.distanceTo(ray.origin));
      }
    }
  }
  return nearest;
}

test("each separately fitted facade has its own measured height in the authored scene", () => {
  assert.equal(pack.buildings.length, 19);
  assert.equal(new Set(pack.buildings.map(entry => entry.id)).size, pack.buildings.length);
  for (const {id, min, max} of pack.buildings) {
    const asset = assetFor.get(id);
    const anchor = originFor.get(id);
    const heights = asset.colliders.flatMap(mesh => mesh.vertices.map(v => v[1]+anchor[1]));
    assert.ok(Math.abs(anchor[0] - (min[0]+max[0])/2) <= .0011, id);
    assert.ok(Math.abs(anchor[2] - (min[2]+max[2])/2) <= .0011, id);
    assert.ok(Math.abs(Math.min(...heights) - min[1]) <= .002, id);
    assert.ok(Math.abs(Math.max(...heights) - max[1]) <= .002, id);
  }
});

test("facade setbacks and the open air above the skyline follow the original scene", () => {
  for (const [y, x] of [[1.2,-37.5164], [30,-41.7151], [79,-16.2663]]) {
    assert.ok(Math.abs(contact("central-05", [-85,y,0], [1,0,0]) - (x+85)) < .08);
  }
  assert.equal(contact("central-05", [-85,99,0], [1,0,0]), Infinity);
});

test("the asphalt and raised sidewalk provide independent support with real openings", () => {
  for (const [x,z] of [[-85,-210],[-85,0],[-85,210],[85,0],[0,-147],[0,148]]) {
    assert.ok(Math.abs(contact("surface-asphalt", [x,5,z], [0,-1,0])-5) < .001);
  }
  assert.ok(Math.abs(contact("surface-sidewalks", [-60,5,0], [0,-1,0])-(5-.321125)) < .001);
  assert.equal(contact("surface-sidewalks", [-85,5,0], [0,-1,0]), Infinity);
  for (const asset of ["surface-asphalt","surface-sidewalks"]) assert.equal(contact(asset,[0,5,0],[0,-1,0]), Infinity);
  assert.deepEqual(pack.assets.filter(asset => asset.pavement).map(asset => asset.id),["times-square-surface-asphalt"]);
});
