import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from "three";
import { restTreePrimitives, treeFrame, treeSources, treeTiles } from "../src/worldBuilder/scene/geographicTreeLod.ts";

import { treeWindPlayback } from "../src/worldBuilder/props/sceneryDetail.ts";
import { frontDelay, weatherAt } from "../src/world/weather.ts";
import { geographicTreeDefinition } from "../src/worldBuilder/generation/geographicTrees.ts";
import { generatedFrontage } from "../src/worldBuilder/generation/depotFrontages.ts";
import { civicSignPlate, signNames, waterfrontSign } from "../src/worldBuilder/generation/waterfrontSigns.ts";

test("city, waterfront, pond and lake trees share the geographic batches and respect builder replacements", () => {
  for (const id of [
    "tree-0", "new-tree-838", "scene-fountain-park-1-6",
    "west-ridge-tree-west-0", "west-ridge-tree-east-1", "west-ridge-park-tree-35", "waterfront-gardens-tree-4",
    "aster-pine-23-4", "land-2-aster-pine-10-1", "duck-pond-tree-0", "land-2-land-1-park-pond-tree-3",
  ]) {
    assert.equal(geographicTreeDefinition({id, piece:"stage-tree-birch-1"}).id, "stage-tree-birch-1");
    assert.equal(geographicTreeDefinition({id, piece:"street-tree"}), undefined);
  }
  assert.equal(geographicTreeDefinition({id:"custom-tree", piece:"stage-tree-birch-1"}), undefined);
});

test("Three Cities uses registered tree varieties in its saved planting slots", () => {
  const map = new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json", import.meta.url);
  const { objects } = JSON.parse(readFileSync(map, "utf8")).authored_layout;
  const trees = objects.filter(object => object.piece.startsWith("stage-tree-"));
  assert.ok(trees.length >= 300);
  assert.ok(new Set(trees.map(tree => tree.piece)).size >= 7);
  assert.ok(!objects.some(object => object.piece === "street-tree"));
  for (const tree of trees) assert.equal(geographicTreeDefinition(tree)?.id, tree.piece, tree.id);
});

test("only fitted waterfront commercial placements receive façade textures", () => {
  const fitted = {
    "west-ridge-laundromat": "commercial-laundromat",
    "west-ridge-bookstore": "commercial-bookstore-b",
    "west-ridge-market": "commercial-com-low-01-2x3-level-1",
    "west-ridge-corner-shops": "commercial-com-low-01-2x2-level-1",
    "geo-block-0-lot-commercial-1": "commercial-comedy-club-2x2",
  };
  for (const [id, asset] of Object.entries(fitted)) {
    assert.ok(generatedFrontage({id, model:{asset}}));
    assert.equal(generatedFrontage({id:"custom-shop", model:{asset}}), undefined);
  }
  assert.equal(generatedFrontage({id:"west-ridge-market", model:{asset:"commercial-laundromat"}}), undefined);
});

test("the library receives Central Library lettering only on its explicit entrance plate", () => {
  const plate = {color:civicSignPlate, shape:"box", solid:false};
  const library = {id:"waterfront-library", piece:"waterfront-library", parts:[plate]};
  assert.equal(signNames[waterfrontSign(library).row], "Central Library");
  assert.equal(waterfrontSign({...library, id:"west-ridge-library", parts:[]}), undefined);
  assert.equal(waterfrontSign({...library, parts:[{...plate, solid:true}]}), undefined);
});

test("tree rendering prefers the installed extremes and can recover from a missing close or coarse level", () => {
  const tree = { urls: ["lod0", "lod1", "lod2"] };
  assert.deepEqual(treeSources(tree, () => true), { close: tree.urls, middle: ["lod1"], coarse: ["lod2"] });
  assert.deepEqual(treeSources(tree, url => url === "lod1"), { close: ["lod1"], middle: [], coarse: ["lod1"] });
  assert.deepEqual(treeSources(tree, url => url === "lod0"), { close: ["lod0"], middle: [], coarse: [] });
  assert.deepEqual(treeSources(tree, () => false), { close: [], middle: [], coarse: [] });
});

test("distant tree tiles retain every owner, its authored position and its picking index", () => {
  const items = [[4,0,6],[-1,0,6],[6,0,-3],[17,0,23],[-1,0,-1],[1020,0,0]].map((position,id) => ({position,id}));
  const tiles = treeTiles(items);
  assert.deepEqual(tiles.get("0:0"), [items[0], items[3]]);
  assert.deepEqual(tiles.get("-1:-1"), [items[4]]);
  assert.deepEqual(tiles.get("10:0"), [items[5]]);
  assert.deepEqual([...tiles.values()].flat().map(item => item.id).sort(), [0,1,2,3,4,5]);
});

test("static tree instances snapshot each skinned primitive in the animated model's coordinate frame", () => {
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute([1,0,0, 0,1,0, 0,0,0], 3));
  shape.setAttribute("normal", new Float32BufferAttribute([1,0,0, 1,0,0, 1,0,0], 3));
  shape.setAttribute("uv", new Float32BufferAttribute([0,.1, .5,.5, .9,1], 2));
  shape.setAttribute("skinIndex", new Uint16BufferAttribute(new Uint16Array(12), 4));
  shape.setAttribute("skinWeight", new Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  shape.setIndex([0,1,2]);
  const root = new Group(), parent = new Group(), bone = new Bone();
  const leaf = new MeshStandardMaterial(), bark = new MeshStandardMaterial();
  const leaves = new SkinnedMesh(shape, leaf), trunk = new Mesh(shape, bark);
  root.add(parent); parent.position.x = 4;
  parent.add(leaves, trunk); leaves.add(bone); trunk.position.z = 2;
  root.updateMatrixWorld(true);
  leaves.bind(new Skeleton([bone]));
  bone.rotation.z = Math.PI / 2;
  const result = restTreePrimitives(root, { rawSize: [2,4,2], origin: [4,0,0] });
  const read = (geo, attr) => new Vector3().fromBufferAttribute(geo.getAttribute(attr), 0);
  assert.equal(result.length, 2);
  const [canopy, stem] = result;
  assert.equal(canopy.material, leaf);
  assert.equal(stem.material, bark);
  assert.ok(read(canopy.geometry, "position").distanceTo(new Vector3(0,.25,0)) < 1e-6);
  assert.ok(read(canopy.geometry, "normal").distanceTo(new Vector3(0,1,0)) < 1e-6);
  assert.ok(read(stem.geometry, "position").distanceTo(new Vector3(.5,0,1)) < 1e-6);
  assert.deepEqual(canopy.geometry.getAttribute("uv").array, shape.getAttribute("uv").array);
  assert.ok(canopy.geometry.boundingSphere.containsPoint(read(canopy.geometry, "position")));
  assert.equal(canopy.geometry.hasAttribute("skinWeight"), false);
  assert.equal(shape.hasAttribute("skinWeight"), true);
  assert.deepEqual(read(shape,"position").toArray(), [1,0,0]);
});

test("nearby tree animations follow local weather with bounded playback", () => {
  const x = 1505, z = 40, delay = frontDelay(x, z);
  const calm = weatherAt(delay + 10, x, z);
  const storm = weatherAt(delay + 135, x, z);
  assert.equal(calm.phase, "clear");
  assert.equal(storm.phase, "storm");
  assert.ok(treeWindPlayback(storm.windMps) > treeWindPlayback(calm.windMps));
  assert.equal(treeWindPlayback(100), 2.2);
  assert.equal(treeWindPlayback(0), .4);
});


test("restored kit trees fit the authored volume using their own transformed, grounded GLB bounds", () => {
  const scene = new Group(), parent = new Group();
  parent.scale.set(2,3,4); parent.position.set(-7,12,-2);
  const tree = new Mesh(new BoxGeometry(3,4,5));
  tree.position.set(2,3,6);
  parent.add(tree); scene.add(parent);
  const frame = treeFrame(scene);
  assert.deepEqual(frame.origin, [-3,15,22]);
  assert.deepEqual(frame.rawSize, [6,12,20]);
  const [{geometry}] = restTreePrimitives(scene, frame);
  geometry.computeBoundingBox();
  assert.deepEqual(geometry.boundingBox.min.toArray(), [-.5,0,-.5]);
  assert.deepEqual(geometry.boundingBox.max.toArray(), [.5,1,.5]);
  assert.throws(() => treeFrame(new Group()), /bounds/);
});

test("portable conifers, compound leaves and broadleaf stands have grounded trunks and separate cutout crowns", async () => {
  const { geographicTreeCanopy } = await import("../src/worldBuilder/scene/geographicTreeCanopy.ts");
  for (const species of ["stage-tree-oak-1", "stage-tree-juniper-1", "stage-tree-pine-3", "stage-tree-acacia-2"]) {
    let triangles = 2000;
    for (const level of ["close", "middle", "coarse"]) {
      const geometry = geographicTreeCanopy(species, level);
      const { position, uv, leafFlex } = geometry.attributes;
      geometry.computeBoundingBox();
      assert.equal(uv.count, position.count);
      assert.ok(geometry.index.count / 3 < triangles);
      triangles = geometry.index.count / 3;
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(position.getX(i)) < .5 && Math.abs(position.getZ(i)) < .5);
        if (position.getY(i) < .15) assert.equal(leafFlex.getX(i), 0);
        if (!leafFlex.getX(i)) continue;
        assert.equal(uv.getX(i) < .5, /pine|juniper/.test(species));
        assert.equal(uv.getY(i) < .5, species.includes("acacia"));
      }
      assert.ok(leafFlex.array.some(flex => flex === 1));
      assert.ok(geometry.boundingBox.min.y <= .001 && geometry.boundingBox.max.y >= .91);
      geometry.dispose();
    }
    assert.ok(triangles < 300);
  }
});

test("portably animated crowns follow local gusts and rain loads while their base and collision stay fixed", async () => {
  const { applyTreeWind } = await import("../src/worldBuilder/scene/treeWind.ts");
  const tree = new Group();
  tree.position.set(180, 3, -8); tree.rotation.y = 1.3; tree.scale.set(3, 9, 4);
  tree.updateMatrix();
  const pose = (x, z, rain, t = 8) => {
    const m = tree.matrix.clone();
    applyTreeWind(m.elements, 0, 9, { windMps: Math.hypot(x,z), windX: x, windZ: z, rain }, t, 180, -8);
    assert.deepEqual(m.elements.slice(12), tree.matrix.elements.slice(12));
    return new Vector3().fromArray(m.elements,4);
  };
  assert.deepEqual(pose(0,0,0).toArray(), [0,9,0]);
  assert.ok(pose(0,0,1).y < 9);
  assert.ok(pose(9,-10,1).x > pose(9,-10,0).x);
  assert.ok(pose(9,-10,1).z < 0);
  assert.notEqual(pose(9,-10,1,8).x, pose(9,-10,1,8.5).x);
  assert.ok(pose(0,98,1).z <= 9 * .18);
});
