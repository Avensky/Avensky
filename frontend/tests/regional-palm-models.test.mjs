import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, Texture, TextureLoader } from "three";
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

test("The coastal palm and agave arrive first, followed by independently moving photographed foliage", async t => {
  const image = new Texture(), models = new Map(), cancel = new AbortController();
  const load = t.mock.method(TextureLoader.prototype, "loadAsync", async () => image);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unavailable"); });
  loadPlantModels(cancel.signal, (id, model) => models.set(id, model));
  assert.deepEqual([...models.keys()], ["palm", "palmFar", "agave"]);
  await setImmediate();
  assert.equal(fetch.mock.callCount(), 0, "Unlisted GLBs must not be requested");
  assert.match(load.mock.calls[0].arguments[0], /\/assets\/terrain\/city-foliage.webp$/);
  assert.equal(image.colorSpace, SRGBColorSpace);
  const part = id => models.get(id).parts[0];
  assert.ok(part("palm").geometry.index.count/3 > 2000);
  assert.ok(part("agave").geometry.hasAttribute("color"));
  assert.notEqual(part("bush").geometry, part("sumac").geometry);
  for (const id of ["palm","palmFar","bush","sumac","tree","flower"]) {
    const { geometry, material } = part(id);
    const flex = geometry.getAttribute("leafFlex");
    assert.equal(flex.count, geometry.attributes.position.count);
    assert.ok(flex.array.some(f => f > 0));
    if (!id.startsWith("palm")) assert.equal(material.map, image);
    const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "" };
    material.onBeforeCompile(shader);
    models.get(id).updateTime(7);
    assert.equal(shader.uniforms.canopyTime.value, 7);
    assert.match(shader.vertexShader, /leafFlex/);
  }
  const petals = models.get("flower").parts[1].geometry;
  petals.computeBoundingBox();
  assert.ok(petals.boundingBox.min.y > .3 && petals.boundingBox.max.y > 1);
  const colors = petals.attributes.color;
  const pinks = new Set();
  for (let i=0; i<colors.count; ++i) {
    if (colors.getX(i) > .3 && colors.getZ(i) > colors.getY(i)) pinks.add(colors.getZ(i));
  }
  assert.ok(pinks.size > 2);
  const disposed = watch([image, ...[...models.values()].flatMap(m =>
    m.parts.flatMap(p => [p.geometry,p.material]))]);
  cancel.abort();
  disposed();
});

test("An atlas resolved after eviction is disposed and never replaces a proxy", async t => {
  const image = new Texture(), ids = [], cancel = new AbortController();
  const disposed = watch([image]);
  const loader = t.mock.method(TextureLoader.prototype, "loadAsync", async () => image);
  loadPlantModels(cancel.signal, id => ids.push(id));
  cancel.abort();
  loadPlantModels(cancel.signal, id => ids.push(id));
  await setImmediate();
  assert.equal(loader.mock.callCount(), 1);
  assert.deepEqual(ids, ["palm","palmFar","agave"]);
  disposed();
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
