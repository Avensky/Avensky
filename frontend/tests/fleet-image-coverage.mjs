import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { Mesh, MeshStandardMaterial, Group, Texture, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { sharedImages, sharedLayouts } from "../src/assets/fleetImageCatalog.ts";
import { changedPixels, pairedViews, withOriginalImages } from "../src/assets/fleetImageParity.ts";
import { preserveXenoLampOrder } from "../src/assets/fleetLampOrder.ts";
import { orderFleetMaterials } from "../src/assets/model3MaterialOrder.ts";
import { roadCatalog } from "../src/vehicles/roadCatalog.ts";

test("shared image catalog covers 99 slots on ten active normalized models", () => {
  assert.equal(sharedImages.length, 36);
  assert.equal(new Set(sharedImages.map(pin => pin.sha256)).size, 36);
  assert.equal(sharedLayouts.length, 10);
  assert.equal(new Set(sharedLayouts.map(row => row.id)).size, 10);
  assert.equal(new Set(sharedLayouts.map(row => row.count + "/" + row.first)).size, 10);
  const occurrences = sharedImages.map(() => 0);
  let bindings = 0;
  for (const { id, slots, count } of sharedLayouts) {
    assert.ok(roadCatalog.find(row => row.id === id)?.url.startsWith("/models/staging-evaluation/vehicles/normalized/"));
    assert.equal(new Set(slots.map(([index]) => index)).size, slots.length);
    for (const [index, pin, pairs] of slots) {
      assert.ok(index >= 0 && index < count && sharedImages[pin] && pairs.length > 0);
      occurrences[pin]++;
      bindings += pairs.length;
    }
  }
  assert.equal(bindings, 106);
  assert.equal(occurrences.reduce((a, b) => a + b), 99);
  const bytes = sharedImages.reduce((sum, pin, i) => {
    assert.match(pin.sha256, /^[a-f0-9]{64}$/);
    assert.ok(occurrences[i] >= 2 && pin.size > 0);
    return sum + pin.width * pin.height * 4 * (occurrences[i] - 1);
  }, 0);
  assert.equal(bytes, 70611864);
});

const id = "c".repeat(64);
const directory = "/__staging-assets/" + id + "/models/staging-evaluation/vehicles/normalized/";
const pins = [
  { image: 11, texture: 12, material: 13, size: 345813 },
  { image: 23, texture: 24, material: 19, size: 212323 },
];

// Two different 800-square base colors in one synthetic Pandem layout.
// Distinct markers stand in for private PNGs. The parser still resolves real
// buffer views, material assignments, samplers, image slots and associations.
function fixture(edit, corrupt) {
  const bytes = Buffer.alloc((274 + 41) * 4 + pins.reduce((n, p) => n + p.size, 0));
  let cursor = 0;
  const bufferViews = Array.from({ length: 274 + 41 }, (_, i) => {
    const pin = pins.find(p => p.image === i - 274);
    const byteLength = pin?.size ?? 4;
    const view = { buffer: 0, byteOffset: cursor, byteLength };
    if (pin) bytes[cursor] = corrupt === pin.image ? 0 : pin.image;
    cursor += (byteLength + 3) & ~3;
    return view;
  });
  const json = {
    asset: { version: "2.0" }, scenes: [{}],
    buffers: [{ byteLength: cursor }], bufferViews,
    images: Array.from({ length: 41 }, (_, i) => ({ bufferView: 274 + i, mimeType: "image/png", extras: { slot: i } })),
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    textures: Array.from({ length: 43 }, () => ({ source: 0, sampler: 0 })),
    materials: Array.from({ length: 34 }, () => ({})),
  };
  for (const { image, texture, material } of pins) {
    json.textures[texture] = { source: image, sampler: 0, name: "base " + image };
    json.materials[material] = { alphaMode: "BLEND", pbrMetallicRoughness: { baseColorTexture: { index: texture } } };
  }
  edit?.(json);
  const header = Buffer.from(JSON.stringify(json));
  const n = (header.length + 3) & ~3;
  const glb = Buffer.alloc(28 + n + cursor);
  glb.write("glTF");
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(n, 12);
  glb.write("JSON", 16);
  glb.fill(32, 20, 20 + n);
  header.copy(glb, 20);
  glb.writeUInt32LE(cursor, 20 + n);
  glb.write("BIN", 24 + n);
  bytes.copy(glb, 28 + n, 0, cursor);
  return glb.buffer;
}

async function fleetTest(t) {
  // Other tests import runtimeAssets with a different release or no release.
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, entries: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id, paths: {} }) },
  });
  t.after(() => vite.close());
  const { installFleetImageReuse } = await vite.ssrLoadModule("/src/assets/fleetSharedImages.ts");
  class Image {
    complete = true;
    constructor(src, size = 800) { this.src = src; this.naturalWidth = this.naturalHeight = size; }
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, "HTMLImageElement");
  Object.defineProperty(globalThis, "HTMLImageElement", { value: Image, configurable: true });
  t.after(() => old ? Object.defineProperty(globalThis, "HTMLImageElement", old) : delete globalThis.HTMLImageElement);
  return { installFleetImageReuse, Image };
}

test("normalized fleet separates two concurrent paint image digests and isolates each owner", async t => {
  const { installFleetImageReuse, Image } = await fleetTest(t);
  const nativeDigest = crypto.subtle.digest.bind(crypto.subtle);
  const hashes = [0, 0], decodes = [0, 0];
  t.mock.method(crypto.subtle, "digest", async (algorithm, data) => {
    const i = pins.findIndex(pin => pin.size === data.byteLength && pin.image === new Uint8Array(data)[0]);
    if (i < 0 || algorithm !== "SHA-256") return nativeDigest(algorithm, data);
    hashes[i]++;
    return Uint8Array.from(Buffer.from(sharedImages[i].sha256, "hex")).buffer;
  });
  let fail = false;
  const loader = new GLTFLoader().register(parser => ({
    name: "SyntheticFleetImages",
    beforeRoot() {
      parser.loadImageSource = async index => {
        const i = pins.findIndex(pin => pin.image === index);
        assert.ok(i >= 0);
        const serial = ++decodes[i];
        await nextTurn();
        if (fail && i === 0) { fail = false; throw Error("synthetic decoder failure"); }
        const texture = new Texture(new Image("blob:fixture-" + i + "-" + serial));
        texture.userData = { ...parser.json.images[index].extras, mimeType: "image/png" };
        texture.needsUpdate = true;
        return texture;
      };
      installFleetImageReuse(parser);
    },
  }));
  async function parse({ path = directory, edit, corrupt } = {}) {
    return (await loader.parseAsync(fixture(edit, corrupt), path)).parser;
  }
  async function pair() {
    const parser = await parse();
    return Promise.all(pins.map(async pin => {
      const material = await parser.getDependency("material", pin.material);
      const map = material.map;
      assert.ok(material.transparent && !material.depthWrite);
      assert.equal(map.colorSpace, SRGBColorSpace);
      assert.equal(map.flipY, false);
      assert.equal(map.magFilter, LinearFilter);
      assert.equal(map.minFilter, LinearMipmapLinearFilter);
      assert.equal(map.wrapS, RepeatWrapping);
      assert.equal(map.wrapT, RepeatWrapping);
      assert.equal(parser.associations.get(map).textures, pin.texture);
      return map;
    }));
  }
  const [first, second] = await Promise.all([pair(), pair()]);
  assert.deepEqual(hashes, [2, 2]);
  assert.deepEqual(decodes, [1, 1]);
  assert.notEqual(first[0].image, first[1].image);
  for (const i of [0, 1]) {
    assert.equal(first[i].image, second[i].image);
    assert.notEqual(first[i], second[i]);
    assert.notEqual(first[i].source, second[i].source);
    let disposed = false;
    second[i].addEventListener("dispose", () => { disposed = true; });
    first[i].offset.x = .5;
    first[i].image = new Image("blob:replacement");
    first[i].dispose();
    assert.equal(disposed, false);
    assert.equal(second[i].offset.x, 0);
    assert.notEqual(first[i].image, second[i].image);
  }

  for (const options of [
    { path: "" }, { path: directory.replace(id, "d".repeat(64)) },
    { path: "/__staging-assets/" + id + "/models/staging-driving/" },
    { corrupt: 11 }, { edit: j => { j.samplers[0].wrapS = 33071; } },
    { edit: j => { j.materials[13].alphaMode = "OPAQUE"; } },
    { edit: j => { j.materials[13].pbrMetallicRoughness.baseColorTexture.texCoord = 1; } },
    { edit: j => { j.materials[13] = { normalTexture: { index: 12 } }; } },
    { edit: j => { j.materials[3].emissiveTexture = { index: 12 }; } },
    { edit: j => { j.textures[12].extensions = { EXT_texture_webp: { source: 11 } }; } },
    { edit: j => { j.images[0].bufferView = 273; } },
  ]) {
    const parser = await parse(options);
    const count = decodes[0];
    const texture = await parser.loadImageSource(11, parser.textureLoader);
    assert.notEqual(texture.image, second[0].image);
    assert.equal(decodes[0], count + 1);
  }
  const again = await pair();
  for (const i of [0, 1]) assert.equal(again[i].image, second[i].image);

  second[0].image.src = "blob:changed";
  const before = decodes[0];
  fail = true;
  const broken = await parse();
  await assert.rejects(broken.loadImageSource(11, broken.textureLoader), /synthetic decoder failure/);
  const replacement = await pair();
  assert.notEqual(replacement[0].image, second[0].image);
  assert.equal(replacement[1].image, second[1].image);
  assert.equal((await pair())[0].image, replacement[0].image);
  assert.equal(decodes[0], before + 2);
  assert.equal(decodes[1], 1);
});

test("Model 3 packed and normalized colors share pixels only after layout and binding checks", async t => {
  const { installFleetImageReuse, Image } = await fleetTest(t);
  const driving = "/__staging-assets/" + id + "/models/staging-driving/";
  const pin = sharedImages.find(p => p.sha256.startsWith("dda8b1dd"));
  assert.equal(pin.size, 239622);
  let loads = 0, hashes = 0;
  t.mock.method(crypto.subtle, "digest", async (algorithm, data) => {
    assert.equal(algorithm, "SHA-256");
    assert.equal(data.byteLength, pin.size);
    hashes++;
    return Uint8Array.from(Buffer.from(pin.sha256, "hex")).buffer;
  });
  function parser(standard, path, edit) {
    const [textures, first, index, material] = standard ? [23, 553, 12, 13] : [22, 25, 5, 9];
    const json = {
      meshes: Array(standard ? 183 : 176), accessors: Array(standard ? 532 : 727),
      materials: Array.from({ length: standard ? 37 : 58 }, () => ({})),
      textures: Array.from({ length: textures }, (_, source) => ({ source })),
      buffers: [{}], bufferViews: Array(first + textures),
      images: Array.from({ length: textures }, (_, i) => ({ bufferView: first + i, mimeType: "image/png" })),
    };
    const names = standard ? { 5: "AL_MATERIAL_00005", 26: "mirror_inside.0", 27: "AL_MATERIAL_00027" }
      : { 9: "primary.001", 38: "glass.0", 39: "glass.1" };
    for (const [slot, name] of Object.entries(names)) json.materials[slot].name = name;
    json.materials[material].pbrMetallicRoughness = { baseColorTexture: { index } };
    json.bufferViews[first + index] = { buffer: 0, byteLength: pin.size };
    edit?.(json);
    const loader = {};
    const p = {
      json, options: { path }, textureLoader: loader,
      getDependency: async () => new ArrayBuffer(pin.size),
      loadImageSource: async () => new Texture(new Image("blob:model3-" + ++loads, 1024)),
    };
    installFleetImageReuse(p);
    return { read: () => p.loadImageSource(index, loader), p };
  }
  const { read, p } = parser(false, driving);
  const [a, b] = await Promise.all([read(), parser(true, directory).read()]);
  assert.equal(hashes, 2);
  assert.equal(loads, 1);
  assert.equal(a.image, b.image);
  assert.notEqual(a.source, b.source);
  a.dispose();
  for (const edit of [
    j => { j.meshes.length--; }, j => { j.materials[39].name = "other"; },
    j => { j.materials[12].emissiveTexture = { index: 5 }; },
    j => { j.materials[9].pbrMetallicRoughness.baseColorTexture.texCoord = 1; },
    j => { j.textures[5].sampler = 1; },
  ]) assert.notEqual((await parser(false, driving, edit).read()).image, b.image);
  assert.equal((await parser(true, driving).read()).image, b.image);
  const loaded = [], built = [];
  p.getDependency = (kind, index) => {
    assert.equal(kind, "texture");
    assert.equal(index, loaded.length);
    return new Promise(resolve => loaded.push(resolve));
  };
  p.loadMaterial = async index => built.push(index);
  orderFleetMaterials(p, id);
  const ready = Promise.all([9, 38, 0].map(i => p.loadMaterial(i)));
  assert.equal(loaded.length, 22);
  while (loaded.length > 1) loaded.pop()();
  await nextTurn();
  assert.deepEqual(built, []);
  loaded.pop()();
  await ready;
  assert.deepEqual(built, [9, 38, 0]);
});

test("image swaps restore shared Sources and detect even one channel or draw change", () => {
  const shared = {}, control = {}, map = new Texture(shared), normalMap = map.clone();
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ map, normalMap }));
  const rig = new Group().add(mesh);
  const versions = [map.version, normalMap.version];
  assert.throws(() => withOriginalImages(rig, new Map([[shared, control]]), () => {
    assert.equal(map.image, control);
    assert.equal(normalMap.image, control);
    throw Error("interrupt draw");
  }), /interrupt draw/);
  assert.equal(map.image, shared);
  assert.equal(normalMap.image, shared);
  assert.deepEqual([map.version, normalMap.version], versions.map(n => n + 2));
  const frame = { calls: 1, triangles: 2, pixels: Uint8Array.of(255, 0, 255, 127) };
  assert.equal(changedPixels(frame, { ...frame, pixels: Uint8Array.of(255, 0, 255, 128) }, "Side"), 1);
  assert.throws(() => changedPixels(frame, { ...frame, calls: 2 }, "Side"), /draw counts/);
  const views = pairedViews({});
  const draw = () => map.image === control ? { ...frame, pixels: Uint8Array.of(255, 1, 255, 127) } : frame;
  views.compare(rig)(0, draw);
  assert.throws(() => views.compare(rig, new Map([[shared, control]]))(0, draw), /substitution changed pixels/);
  assert.equal(map.image, shared);
});

test("independent draw-order differences require exact sequence and pixel replay", () => {
  const a = new Mesh(), b = new Mesh(), rig = new Group().add(a, b);
  let sort = null;
  const renderer = { setOpaqueSort: fn => { sort = fn; }, setTransparentSort() {} };
  const views = pairedViews(renderer);
  const render = (objects, delta = 0) => () => {
    const list = objects.map(object => ({ object }));
    if (sort) list.sort(sort);
    for (const { object } of list) object.onBeforeRender();
    return { calls: 2, triangles: 2, pixels: Uint8Array.of(list[0].object === a ? 1 : 2, 0, 0, delta) };
  };
  views.compare(rig)(0, render([a, b]));
  views.compare(rig, new Map())(0, render([b, a]));
  assert.match(views.summary(), /replay exact/);
  assert.equal(sort, null);
  assert.throws(() => views.compare(rig, new Map())(0, render([b, a], 1)), /replay changed/);
  assert.throws(() => views.compare(rig, new Map())(0, render([a, b], 1)), /same order/);
  assert.equal(sort, null);
});

test("Xeno lamp housing waits for its emissive mesh even when the housing texture is warm", async () => {
  for (const wide of [false, true]) {
    const id = "review-gr86-zn8-xeno-" + (wide ? "wide" : "rz");
    const json = { meshes: [], materials: [], textures: [], accessors: [] };
    for (const [mesh, material, image] of [[21, wide ? 9 : 8, 8], [41, 27, 38]]) {
      json.meshes[mesh] = { primitives: [{ material, attributes: { POSITION: mesh } }] };
      json.accessors[mesh] = { count: 3, min: [0, 0, 0], max: [1, 1, 1] };
      json.materials[material] = { alphaMode: "BLEND", pbrMetallicRoughness: { baseColorTexture: { index: material } } };
      json.textures[material] = { source: image };
    }
    const calls = [], first = Promise.withResolvers();
    const parser = {
      json,
      loadMesh: async i => { calls.push(i); return i; },
      getDependency(kind, i) {
        calls.push(kind + i);
        return kind === "mesh" ? first.promise : Promise.resolve();
      },
    };
    const original = parser.loadMesh;
    preserveXenoLampOrder(parser, "review-gr86-zn8-pandem-v1");
    assert.equal(parser.loadMesh, original);
    json.accessors[41].max[0] = 2;
    preserveXenoLampOrder(parser, id);
    assert.equal(parser.loadMesh, original);
    json.accessors[41].max[0] = 1;
    preserveXenoLampOrder(parser, id);
    const housing = parser.loadMesh(41);
    await nextTurn();
    assert.deepEqual(calls, ["mesh21", "material27"]);
    assert.equal(await parser.loadMesh(11), 11);
    first.resolve(await parser.loadMesh(21));
    assert.equal(await housing, 41);
    assert.deepEqual(calls.slice(2), [11, 21, 41]);
  }
});

test("five preview trucks share verified JPEG and PNG pixels but never texture state", async t => {
  const { installFleetImageReuse, Image } = await fleetTest(t);
  const path = "/__staging-assets/" + id + "/models/staging-detail/trucks/";
  const pins = [
    [5, "image/jpeg", 434876, 2048, "c283b0713b116888ffe2c1575511014f517fd04fa2c4748fc3ddf49a2b0d7313"],
    [9, "image/png", 1993, 512, "87adbe84acc0f65bf6dfb04e4f3576578e46a54d38f653ca0fe9a5aa4f905451"],
  ];
  t.mock.method(crypto.subtle, "digest", async (algorithm, data) => {
    assert.equal(algorithm, "SHA-256");
    const hash = pins.find(p => p[2] === data.byteLength)[4];
    return new Uint8Array(data)[0] ? new ArrayBuffer(32) : Uint8Array.from(Buffer.from(hash, "hex")).buffer;
  });
  let loads = 0;
  function read([count, meshes, materials, first], invalid = false, route = path) {
    const [index, mimeType, byteLength, size] = pins[Number(count === 10)];
    const view = count === 10 ? 89 : first + index;
    const images = Array(count), bufferViews = [];
    images[0] = { bufferView: first };
    images[index] = { mimeType, bufferView: view, extras: { model: meshes } };
    bufferViews[view] = { buffer: 0, byteLength };
    const data = new Uint8Array(byteLength);
    if (invalid) data[0]++;
    const p = {
      options: { path: route }, textureLoader: {},
      json: { images, bufferViews, buffers: [{}], meshes: Array(meshes), materials: Array(materials) },
      getDependency: async () => data.buffer,
      loadImageSource: async () => new Texture(new Image("blob:truck-" + ++loads, size)),
    };
    installFleetImageReuse(p);
    return p.loadImageSource(index, p.textureLoader);
  }
  const trx = [35,39,43,0], rescue = [10,159,36,0];
  const [wrecker, recovery, cab, sprint, strand] = await Promise.all([
    read([6,21,26,22]), read(trx), read([10,150,24,0]), read([10,151,31,0]), read(rescue),
  ]);
  assert.equal(loads, 2);
  assert.equal(wrecker.image, recovery.image);
  assert.equal(cab.image, sprint.image);
  assert.equal(cab.image, strand.image);
  assert.notEqual(recovery.source, wrecker.source);
  assert.notEqual(cab.source, strand.source);
  assert.equal(recovery.userData.mimeType, "image/jpeg");
  assert.equal(strand.userData.mimeType, "image/png");
  assert.equal(strand.userData.model, 159);
  assert.notEqual((await read(trx, true)).image, recovery.image);
  assert.notEqual((await read(rescue, false, "/other/")).image, strand.image);
  assert.notEqual((await read([10,160,36,0])).image, strand.image);
});
