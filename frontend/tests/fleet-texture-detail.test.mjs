import assert from "node:assert/strict";
import test from "node:test";
import { LinearFilter, MeshStandardMaterial, NoColorSpace, SRGBColorSpace, Texture } from "three";
import { createServer } from "vite";
import { applyFleetTextureDetail } from "../src/assets/fleetTextureDetail.ts";

const normalized = "/__staging-assets/test/models/staging-evaluation/vehicles/normalized/";
const driving = "/__staging-assets/test/models/staging-driving/";

function fixture(assetId = "model-3-realistic-graphics", name = "primary.001", path = normalized) {
  const map = new Texture({ width: 1024, height: 512 });
  map.colorSpace = SRGBColorSpace;
  const normalMap = new Texture({ width: 1024, height: 1024 });
  const material = new MeshStandardMaterial({ name, map, normalMap });
  const json = {
    asset: { extras: { avenskyPlacement: { state: "Normalized" }, avenlab: { schema: 1, assetId } } },
    materials: [{ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ bufferView: 0 }], bufferViews: [{ byteLength: 4096 }],
  };
  const parser = { options: { path }, json, associations: new Map([[map, { textures: 0 }], [material, { materials: 0 }]]) };
  return { map, material, json, parser };
}

test("both loader paths tune reviewed color maps before upload and keep the original image and sampler", async t => {
  const vite = await createServer({ configFile: false, logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "test", paths: {} }) } });
  t.after(() => vite.close());
  const plugins = await vite.ssrLoadModule("/src/assets/embeddedTextureImages.ts");
  for (const plugin of [plugins.embeddedTextureImages, plugins.baselineTextureImages]) {
    for (const [id, name, path] of [
      ["model-3-realistic-graphics", "primary.001", normalized],
      ["model-3-standard-source", "AL_MATERIAL_00016", driving],
      ["corvette-stingray-harlows", "Main_Decal", driving],
      ["corvette-stingray-c8-2019", "Carbon Fiber", normalized],
      ["trueno-ae86-1985", "AE86:MI_Thick_Tire1", normalized],
    ]) {
      const { parser, material, map } = fixture(id, name, path);
      const { image, source, version, minFilter, magFilter } = map;
      plugin(parser).afterRoot();
      assert.equal(map.anisotropy, 4, id);
      assert.equal(material.normalMap.anisotropy, 1);
      assert.equal(material.map, map);
      assert.equal(map.image, image);
      assert.equal(map.source, source);
      assert.deepEqual([map.version, map.minFilter, map.magFilter], [version, minFilter, magFilter]);
      map.anisotropy = 8;
      plugin(parser).afterRoot();
      assert.equal(map.anisotropy, 8);
    }
  }
});

test("uploads, unrelated releases, alternate slots, alpha and non-trilinear maps keep their samplers", () => {
  const changes = {
    upload: f => { f.parser.options.path = ""; },
    otherRelease: f => { f.parser.options.path = normalized.replace("/test/", "/other/"); },
    otherAsset: f => { f.json.asset.extras.avenlab.assetId = "other"; },
    unrelated: f => { f.json.materials[0].name = "glass.0"; },
    preview: f => { f.json.asset.extras.avenskyPlacement.state = "Preview"; },
    external: f => { f.json.images[0].uri = "paint.png"; },
    missing: f => { f.json.bufferViews = []; },
    changedBinding: f => { f.parser.associations.get(f.map).textures = 7; },
    mask: f => { f.json.materials[0].alphaMode = "MASK"; },
    blend: f => { f.json.materials[0].alphaMode = "BLEND"; },
    transparent: f => { f.material.transparent = true; },
    cutout: f => { f.material.alphaTest = 0.1; },
    small: f => { f.map.image.height = 256; },
    linear: f => { f.map.colorSpace = NoColorSpace; },
    noMips: f => { f.map.generateMipmaps = false; },
    bilinear: f => { f.map.minFilter = LinearFilter; },
    packed: f => { f.material.roughnessMap = f.map; },
    shared: f => {
      const other = new MeshStandardMaterial({ map: f.map, transparent: true });
      f.parser.associations.set(other, { materials: 0 });
    },
  };
  for (const [label, change] of Object.entries(changes)) {
    const f = fixture();
    change(f);
    applyFleetTextureDetail(f.parser, "test");
    assert.equal(f.map.anisotropy, 1, label);
  }
  const f = fixture();
  applyFleetTextureDetail(f.parser);
  assert.equal(f.map.anisotropy, 1);
});
