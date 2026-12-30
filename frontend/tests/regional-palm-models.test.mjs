import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const sycamore = "/models/staging-evaluation/world/trees/sycamore/sycamore/lod2.glb";
const paths = {};
globalThis.__STAGING_ASSET_RELEASE__ = { id: "test-release", paths };
const { loadPlantModels } = await import("../src/world/palmPlantModels.ts");
delete globalThis.__STAGING_ASSET_RELEASE__;

function watch(resources) {
  const counts = new Map();
  for (const item of new Set(resources)) {
    counts.set(item, 0);
    item.addEventListener("dispose", () => counts.set(item, counts.get(item)+1));
  }
  return () => counts.forEach((count, item) => assert.equal(count, 1, item.type));
}

test("An unlisted release loads only the authored agave with no substitute palms or flowers", async t => {
  const models = new Map(), cancel = new AbortController();
  const load = t.mock.method(TextureLoader.prototype, "loadAsync", async () => new Texture());
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unavailable"); });
  loadPlantModels(cancel.signal, (id, model) => models.set(id, model));
  await setImmediate();
  assert.deepEqual([...models.keys()], ["agave"]);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(load.mock.callCount(), 0);
  const {geometry,material}=models.get("agave").parts[0];
  assert.ok(geometry.hasAttribute("color"));
  assert.equal(geometry.index.count/3,92);
  const disposed = watch([geometry,material]);
  cancel.abort();
  disposed();
  const added=[];
  loadPlantModels(cancel.signal, id => added.push(id));
  assert.deepEqual(added,[]);
});

for (const late of [false,true]) test("Listed private tree preserves source art and releases " +
  (late ? "a late decode" : "the rest pose"), async t => {
  paths[sycamore] = true;
  t.after(() => { delete paths[sycamore]; });
  const cancel = new AbortController(), models = new Map();
  const scene = new Group(), texture = new Texture();
  const source = new Mesh(new BoxGeometry(4,8,3), new MeshStandardMaterial({ map: texture }));
  source.position.set(3,7,4);
  scene.add(source);
  const disposed = watch([source.geometry,source.material,texture]);
  t.mock.method(TextureLoader.prototype, "loadAsync", async () => { throw Error("atlas offline"); });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array([1])));
  const parse = t.mock.method(GLTFLoader.prototype, "parseAsync", async () => {
    if (late) cancel.abort();
    return { scene };
  });
  loadPlantModels(cancel.signal, (id, model) => models.set(id, model));
  await setImmediate();
  assert.deepEqual(fetch.mock.calls[0].arguments, ["/__staging-assets/test-release"+sycamore, { signal: cancel.signal }]);
  assert.equal(parse.mock.callCount(), 1);
  assert.equal(models.has("tree"), false);
  assert.equal(models.has("sycamore"), !late);
  if (!late) {
    const { geometry,material } = models.get("sycamore").parts[0];
    assert.equal(material, source.material);
    assert.notEqual(geometry, source.geometry);
    geometry.computeBoundingBox();
    assert.deepEqual(geometry.boundingBox.min.toArray(), [-.5,0,-.5]);
    assert.deepEqual(geometry.boundingBox.max.toArray(), [.5,1,.5]);
    const released = watch([geometry]);
    cancel.abort();
    released();
  }
  disposed();
});
