import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { Texture, TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const id = "a".repeat(64);
const directory = "/__staging-assets/" + id + "/models/staging-evaluation/vehicles/normalized/";
const length = 521854;

// Synthetic GLB with a single image bufferView. No licensed payloads in tests.
function model(image, pairs, edit, byte) {
  const json = {
    asset: { version: "2.0" }, scenes: [{}],
    buffers: [{ byteLength: length }],
    bufferViews: [{ buffer: 0, byteLength: length }],
    images: Array.from({length: image + 1}, () => ({})),
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    textures: Array.from({length: pairs.at(-1)[0] + 1}, () => ({})),
    materials: Array.from({length: pairs.at(-1)[1] + 1}, () => ({})),
  };
  json.images[image] = { bufferView: 0, mimeType: "image/png", extras: { slot: image } };
  for (const [index, material] of pairs) {
    json.textures[index] = { source: image, sampler: 0, name: "slot " + image };
    json.materials[material] = { normalTexture: { index } };
  }
  edit?.(json);
  const header = Buffer.from(JSON.stringify(json));
  const n = (header.length + 3) & ~3, bin = (length + 3) & ~3;
  const bytes = Buffer.alloc(28 + n + bin);
  bytes.write("glTF");
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(n, 12);
  bytes.write("JSON", 16);
  bytes.fill(32, 20, 20 + n);
  header.copy(bytes, 20);
  bytes.writeUInt32LE(bin, 20 + n);
  bytes.write("BIN", 24 + n);
  bytes[28 + n] = byte;
  return bytes.buffer;
}

test("normalized fleet reuses only the pinned normal through the GLTFParser plugin", async t => {
  class Image {
    complete = true;
    naturalWidth = 512;
    naturalHeight = 512;
    constructor(url) { this.src = url; }
  }
  for (const [key, value] of Object.entries({
    self: globalThis, document: {}, HTMLImageElement: Image,
    createImageBitmap: () => { throw Error("unexpected bitmap decode"); },
  })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  // The shared suite can load the garage before this fixture runs. Use
  // a separate module graph for the synthetic release and its image cache.
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, entries: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id, paths: {} }) },
  });
  t.after(() => vite.close());
  const { embeddedTextureImages } = await vite.ssrLoadModule("/src/assets/embeddedTextureImages.ts");
  const loader = new GLTFLoader().register(embeddedTextureImages);
  let decodes = 0, hashes = 0;
  t.mock.method(TextureLoader.prototype, "load", (url, onLoad) => {
    assert.match(url, /^blob:/);
    decodes++;
    const texture = new Texture(new Image(url));
    texture.needsUpdate = true;
    setImmediate(() => onLoad(texture));
    return texture;
  });
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  t.mock.method(crypto.subtle, "digest", async (algorithm, data) => {
    hashes++;
    assert.equal(algorithm, "SHA-256");
    assert.equal(data.byteLength, length);
    // Only the synthetic marker stands in for the known private image.
    if (new Uint8Array(data)[0] !== 23) return digest(algorithm, data);
    return Uint8Array.from(Buffer.from("06d4c37a1bc741039d34af2f57b7fb493a4b50a4f26a7f73d0f63a60916c0327", "hex")).buffer;
  });
  async function load({ image = 0, pairs = [[0, 0]], path = directory, edit, byte = 23 } = {}) {
    const { parser } = await loader.parseAsync(model(image, pairs, edit, byte), path);
    const texture = await parser.getDependency("texture", pairs[0][0]);
    assert.ok(texture?.isTexture);
    assert.equal(texture.flipY, false);
    assert.equal(parser.associations.get(texture).textures, pairs[0][0]);
    return texture;
  }

  const textures = await Promise.all([
    load(), load(), load({ image: 18, pairs: [[18, 21]] }), load({ image: 1, pairs: [[1, 2]] }),
    load({ image: 1, pairs: [[1, 1]] }), load({ pairs: [[0, 0], [1, 1]] }),
    load({ image: 1, pairs: [[1, 1]] }), load({ image: 1, pairs: [[1, 1]] }),
    load({ pairs: [[0, 0], [2, 1]] }),
  ]);
  assert.equal(hashes, 9);
  assert.equal(decodes, 1);
  assert.equal(new Set(textures).size, 9);
  assert.equal(new Set(textures.map(t => t.image)).size, 1);
  const [first, second, third] = textures;
  assert.equal(third.name, "slot 18");
  assert.deepEqual(third.userData, { slot: 18, mimeType: "image/png" });
  const original = second.image;
  let disposed = 0;
  second.addEventListener("dispose", () => disposed++);
  first.offset.x = 0.5;
  first.image = new Image("blob:replacement");
  first.dispose();
  assert.equal(disposed, 0);
  assert.equal(second.offset.x, 0);
  assert.equal(second.image, original);
  assert.equal((await load()).image, original);

  // Mirror the audited slot in the driving document without any private bytes.
  const driving = "/__staging-assets/" + id + "/models/staging-driving/";
  function corvette(json) {
    json.images.push(...Array.from({ length: 32 }, () => ({})));
    json.images[0].bufferView = 293;
    json.bufferViews = Array(294).fill(json.bufferViews[0]);
  }
  const driver = await load({ path: driving, edit: corvette });
  assert.equal(decodes, 1);
  assert.equal(driver.image, original);
  assert.notEqual(driver, second);
  assert.notEqual(driver.source, second.source);
  driver.offset.y = 0.4;
  driver.dispose();
  assert.equal(second.offset.y, 0);
  assert.equal(disposed, 0);

  for (const options of [
    { path: driving }, { path: driving + "other/", edit: corvette },
    { path: driving.replace(id, "b".repeat(64)), edit: corvette },
    { path: driving, edit: corvette, byte: 24 },
    { path: driving, edit: j => { corvette(j); j.samplers[0].wrapS = 33071; } },
    { path: driving, edit: j => { corvette(j); j.materials[0].emissiveTexture = { index: 0 }; } },
    { path: "" }, { path: directory.replace(id, "b".repeat(64)) },
    { path: "https://example.org" + directory }, { path: directory + "unrelated/" },
    { byte: 24 }, { edit: j => j.samplers[0].wrapS = 33071 },
    { edit: j => j.materials[0].normalTexture.texCoord = 1 },
    { edit: j => j.materials[0].normalTexture.scale = 0.5 },
    { edit: j => j.materials[0].normalTexture.extensions = { KHR_texture_transform: {} } },
    { edit: j => j.materials[0].pbrMetallicRoughness = { baseColorTexture: { index: 0 } } },
    { edit: j => j.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 0 } } } },
    { edit: j => j.bufferViews[0].byteLength-- }, { image: 1, pairs: [[1, 0]] },
  ]) {
    const count = decodes;
    assert.notEqual((await load(options)).image, original);
    assert.equal(decodes, count + 1);
  }
  assert.equal((await load()).image, original);
  original.src = "blob:changed";
  const replacement = await load();
  assert.notEqual(replacement.image, original);
  assert.equal((await load()).image, replacement.image);
  second.dispose();
  assert.equal(disposed, 1);
});
