import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { modelVisible } from "../src/worldBuilder/models/modelCatalog.ts";

let vite, modelDraws, releaseModelDraws;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  ({ modelDraws, releaseModelDraws } = await vite.ssrLoadModule("/src/worldBuilder/models/modelDraws.ts"));
});
after(async () => { await vite?.close(); });

test("authored floors, walls and roofs retain their masks at every building level", () => {
  const scene = new Group(), objects = [];
  const asset = { id: "corner-hotel-common-access", category: "buildings", render_roles: "mesh-extras",
    lods: [{ url: "/private-fixture.glb", sha256: "a".repeat(64), lod: 0 }], source_scale: 1,
    origin: [0, 0, 0], size: [10, 12, 10] };
  // A top-storey floor must not become a roof; horizontal wall faces and
  // furniture must not become floors. This exercises real prepared geometry.
  for (const [role, y] of [["floor", 10], ["walls", 5], ["roof", 2], [undefined, 0.2]]) {
    const mesh = new Mesh(new BoxGeometry(2, .2, 2), new MeshBasicMaterial());
    mesh.position.y = y; mesh.userData.avenskyRole = role;
    scene.add(mesh); objects.push(mesh);
  }
  const sourceVertices = objects.map(mesh => Array.from(mesh.geometry.attributes.position.array));
  const draws = modelDraws(scene, asset);
  assert.equal(draws.length, 4);
  assert.deepEqual(draws.map(draw => draw.role), ["floor", "walls", "roof", "details"]);
  const masks = { visible: { floor: true, walls: false, roof: true, details: true } };
  assert.deepEqual(draws.filter(draw => modelVisible(draw.role, masks)).map(draw => draw.role), ["floor", "roof", "details"]);
  assert.equal(modelDraws(scene, asset), draws, "placed copies reuse prepared geometry");
  const legacy = modelDraws(scene, { ...asset, render_roles: undefined });
  assert.notEqual(legacy, draws, "different catalog policies never share the wrong prepared roles");
  assert.ok(legacy.some(draw => draw.role === "roof" && draw.material === objects[0].material),
    "ordinary commercial buildings keep their existing face classifier");
  for (let i = 0; i < objects.length; i++) {
    assert.deepEqual(Array.from(objects[i].geometry.attributes.position.array), sourceVertices[i]);
    assert.equal(objects[i].parent, scene);
  }
  releaseModelDraws(scene);
  for (const mesh of objects) { mesh.geometry.dispose(); mesh.material.dispose(); }
});

test("legacy Loft roles remain explicit and untagged models do not opt in themselves", () => {
  const scene = new Group(), mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  mesh.userData.avenskyRole = "floor"; scene.add(mesh);
  const base = { lods: [{ url: "/private-fixture.glb", sha256: "b".repeat(64), lod: 0 }],
    source_scale: 1, origin: [0, 0, 0], size: [2, 2, 2], category: "prefabs" };
  assert.deepEqual(modelDraws(scene, { ...base, id: "loft13-shell" }).map(draw => draw.role), ["floor"]);
  assert.deepEqual(modelDraws(scene, { ...base, id: "ordinary-prop" }).map(draw => draw.role), ["details"]);
  releaseModelDraws(scene); mesh.geometry.dispose(); mesh.material.dispose();
});

test("House 16 preserves the hinge pivot and nested multi-material roles without double placement", () => {
  const scene = new Group(), root = new Group(), part = new Group();
  root.name = "h16_entry"; root.position.set(1.2, 0, 5.6); root.rotation.y = -1.658;
  part.userData.avenskyRole = "walls";
  const panel = new Mesh(new BoxGeometry(1, 2, .05), new MeshBasicMaterial());
  panel.position.set(-.5, 1, 0);
  scene.add(root); root.add(part); part.add(panel);
  const draws = modelDraws(scene, { id:"modern16-entry", render_roles:"mesh-extras",
    source_node:"h16_entry", lods:[{sha256:"h16"}], source_scale:1, origin:[0,0,0], size:[1,2,1] });
  assert.equal(draws.length, 1);
  assert.equal(draws[0].role, "walls");
  const geometry = draws[0].geometry;
  geometry.computeBoundingBox();
  assert.ok(Math.abs(geometry.boundingBox.min.x + 1) < .00001);
  assert.ok(Math.abs(geometry.boundingBox.max.x) < .00001);
  assert.equal(root.position.z, 5.6);
  releaseModelDraws(scene);
});

test("House 16 adds an editable group to the same world and shares one private bundle", async () => {
  const { emptyLayout, layoutJSON, parseLayoutText, updatePiece } = await import("../src/worldBuilder/document/layoutDocument.ts");
  const { placeSceneKit } = await import("../src/worldBuilder/generation/sceneKits.ts");
  const { MODERN_HOUSE_16, modernHouse16Assets, house16Door, house16Bundle, nearbyHouse16, verifyHouse16 } =
    await import("../src/worldBuilder/models/modernHouse16.ts");
  const base = emptyLayout("house_16");
  const { layout, groupId } = placeSceneKit(base, MODERN_HOUSE_16, null, [10,2,20], 90);
  assert.equal(layout.map_id, base.map_id);
  assert.equal(layout.ground, base.ground);
  assert.equal(layout.repeat, base.repeat);
  assert.equal(layout.objects.length, 13);
  assert.equal(new Set(modernHouse16Assets.map(a => a.source_node)).size, 13);
  assert.ok(modernHouse16Assets.every(a => a.collision_kind === "authored-proxy" && a.colliders.length &&
    a.lods[0].url === house16Bundle.url && a.lods[0].sha256 === house16Bundle.sha256));
  const entry = layout.objects.find(o => o.id === groupId + "-entry");
  assert.ok(Math.abs(entry.position[0] - 15.60004) < .001);
  assert.ok(Math.abs(entry.position[2] - 18.79992) < .001);
  assert.equal(entry.yaw, -5);
  assert.deepEqual(house16Door(entry, layout.objects), { open: -5, closed: 90 });
  const closed = updatePiece(layout, entry.id, {yaw:90});
  assert.deepEqual(parseLayoutText(layoutJSON(closed)), closed);
  assert.equal(entry.yaw, -5);
  assert.equal(nearbyHouse16(layout.objects.map(o => ({id:o.id,distance:3})), "low", new Set()).length,13);
  await assert.rejects(verifyHouse16(new Blob(["wrong"])), /prepared/);
  await assert.rejects(verifyHouse16(new Blob([new Uint8Array(house16Bundle.size)])), /match/);
});
