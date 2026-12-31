import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import scenery from "../scripts/staging-world-models.json" with { type: "json" };

const sycamore = "/models/staging-evaluation/world/trees/sycamore/sycamore/lod0.glb";
const entry = scenery.find(row=>row.url===sycamore);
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

test("No approved artwork means no foliage, even if reduced trees are available", async t => {
  const models = new Map(), cancel = new AbortController();
  const reduced=sycamore.replace("lod0","lod2");
  paths[reduced]=true;
  t.after(()=>{delete paths[reduced];});
  const load = t.mock.method(TextureLoader.prototype, "loadAsync", async () => new Texture());
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("unavailable"); });
  await loadPlantModels(cancel.signal, (id, model) => models.set(id, model));
  assert.deepEqual([...models.keys()], []);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(load.mock.callCount(), 0);
  cancel.abort();
  const added=[];
  await loadPlantModels(cancel.signal, id => added.push(id));
  assert.deepEqual(added,[]);
});

test("A changed, unavailable or partially textured Sycamore cannot become a tree",async t=>{
  const life=new AbortController(),published=[];
  paths[sycamore]=true;
  const old={...entry};
  t.after(()=>{life.abort();delete paths[sycamore];Object.assign(entry,old);});
  let missing=true;
  t.mock.method(globalThis,"fetch",async()=>missing ? new Response(null,{status:403}):new Response(new Uint8Array([1])));
  const parse=t.mock.method(GLTFLoader.prototype,"parseAsync",async()=>{
    const scene=new Group();
    for(const i of [0,1,2])scene.add(new Mesh(new BoxGeometry(4,8,3),
      new MeshStandardMaterial({map:i===2 ? null:new Texture(),normalMap:new Texture(),alphaTest:i ? .45 : 0})));
    return {scene};
  });
  const load=()=>loadPlantModels(life.signal,id=>published.push(id));
  await load();
  missing=false;
  await load();
  entry.sha256=createHash("sha256").update(new Uint8Array([1])).digest("hex");
  await load();
  assert.equal(parse.mock.callCount(),0);
  entry.size=1;
  await load();
  assert.equal(parse.mock.callCount(),1);
  assert.deepEqual(published,[]);
});

for (const late of [false,true]) test("Listed private tree preserves source art and releases " +
  (late ? "a late decode" : "the rest pose"), async t => {
  paths[sycamore] = true;
  const old={...entry};
  entry.sha256=createHash("sha256").update(new Uint8Array([1])).digest("hex");
  entry.size=1;
  t.after(() => { delete paths[sycamore];Object.assign(entry,old); });
  const cancel = new AbortController(), models = new Map();
  const scene = new Group();
  for(const alphaTest of [0,.45,.45]) {
    const part = new Mesh(new BoxGeometry(4,8,3), new MeshStandardMaterial({map:new Texture(),normalMap:new Texture(),alphaTest}));
    part.position.set(3,7,4);
    scene.add(part);
  }
  const source = scene.children[0];
  const disposed = watch(scene.children.flatMap(m=>[m.geometry,m.material,m.material.map,m.material.normalMap]));
  t.mock.method(TextureLoader.prototype, "loadAsync", async () => { throw Error("atlas offline"); });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array([1])));
  const parse = t.mock.method(GLTFLoader.prototype, "parseAsync", async () => {
    if (late) cancel.abort();
    return { scene };
  });
  await loadPlantModels(cancel.signal, (id, model) => models.set(id, model));
  assert.deepEqual(fetch.mock.calls[0].arguments, ["/__staging-assets/test-release"+sycamore,
    { signal: cancel.signal,credentials:"same-origin",redirect:"error" }]);
  assert.equal(parse.mock.callCount(), 1);
  assert.equal(models.has("tree"), false);
  assert.equal(models.has("sycamore"), !late);
  if (!late) {
    assert.equal(models.get("sycamore").parts.length,3);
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
