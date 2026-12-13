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
