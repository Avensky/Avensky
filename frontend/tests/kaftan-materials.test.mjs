import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { createServer } from "vite";

let vite, restoreDressMaterial, prepareKaftanPortraitMaterials, shortSkirtWeave;
before(async () => {
  vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ restoreDressMaterial, prepareKaftanPortraitMaterials } = await vite.ssrLoadModule("/src/game/characters/dressMaterials.ts"));
  ({ shortSkirtWeave } = await vite.ssrLoadModule("/src/game/characters/shortSkirtFabric.ts"));
});
after(async () => { await vite?.close(); });

function material(name, channel, atlas) {
  const result = new MeshStandardMaterial({ name, color: "#c8b89f", normalMap: atlas, roughness: .8 });
  result.userData.tintChannel = channel;
  result.normalScale.setScalar(.7);
  return result;
}

test("all five kaftans use fine cloth detail while retaining their authored atlas and dye colors", () => {
  const atlas = new Texture(), authoredColor = new Texture();
  const materials = [];
  try {
    for (let i = 1; i <= 5; i++) {
      const style = `0${i}`, id = `medieval-kaftan-${style}`;
      for (const channel of ["fabric", "trim"]) {
        const cloth = material(`Kaftan_${style}_${channel}`, channel, atlas);
        materials.push(cloth);
        const color = cloth.color.clone();
        restoreDressMaterial(cloth, id, channel, true);
        assert.equal(cloth.map, shortSkirtWeave(), `${id} ${channel} reuses the shared fine weave`);
        assert.equal(cloth.normalMap, atlas, "the source seams still come from the original atlas");
        assert.deepEqual(cloth.color, color, "the cloth's original color remains available for dye/reset");
        assert.equal(cloth.roughness, .89);
        assert.ok(Math.abs(cloth.normalScale.x - .756) < 1e-8);
      }
      const textured = material(`Kaftan_${style}_fabric`, "fabric", atlas);
      textured.map = authoredColor;
      materials.push(textured);
      restoreDressMaterial(textured, id, "fabric", true);
      assert.equal(textured.map, authoredColor, "an authored base-color texture takes precedence");
    }
    const withoutUV = material("Kaftan_04_laces", "trim", atlas);
    materials.push(withoutUV);
    restoreDressMaterial(withoutUV, "medieval-kaftan-04", "trim", false);
    assert.equal(withoutUV.map, null, "a material without UVs does not get an unusable texture");
    assert.deepEqual(atlas.repeat.toArray(), [1, 1], "weave tiling does not retile the shared seam atlas");
    assert.equal(atlas.channel, 0);
  } finally {
    materials.forEach(part => part.dispose());
    atlas.dispose();
    authoredColor.dispose();
  }
});

test("kaftan leather, cord and metal stay distinct and other gown finishes are unchanged", () => {
  const atlas = new Texture();
  const cases = [
    ["medieval-kaftan-04", "Kaftan_04_belt", "trim", "Medieval leather", .59, 0],
    ["medieval-kaftan-04", "Kaftan_04_laces", "trim", "Medieval cord", .73, 0],
    ["medieval-kaftan-04", "Kaftan_04_hardware", "hardware", undefined, .41, .65],
    ["linen-nightgown", "Shirt_FRONT", "fabric", "Medieval linen", .89, 0],
    ["medieval-01", "Overdress_FRONT", "fabric", "Medieval twill", .79, 0],
    ["medieval-04", "Dress_FRONT", "fabric", "Medieval silk", .48, 0],
  ];
  try {
    for (const [id, name, channel, texture, roughness, metalness] of cases) {
      const part = material(name, channel, atlas);
      try {
        restoreDressMaterial(part, id, channel, true);
        assert.equal(part.map?.name, texture, name);
        assert.equal(part.roughness, roughness, name);
        assert.equal(part.metalness, metalness, name);
        assert.equal(part.normalMap, atlas);
        assert.notEqual(part.map, shortSkirtWeave());
      } finally { part.dispose(); }
    }
  } finally { atlas.dispose(); }
});

test("kaftan card finishes match worn materials and release only their own clones", () => {
  const atlas = new Texture();
  const geometry = new BufferGeometry().setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  const cloth = material("Kaftan_04_fabric", "fabric", atlas);
  const trim = material("Kaftan_04_trim", "trim", atlas);
  const belt = material("Kaftan_04_belt", "trim", atlas);
  const root = new Group();
  const parts = [
    ["CLOTH_KAFTAN_04_BODY_FABRIC", cloth],
    ["CLOTH_KAFTAN_04_SLEEVE_FABRIC", cloth],
    ["CLOTH_KAFTAN_04_BODY_TRIM", [trim, belt]],
    ["CLOTH_MEDIEVAL_04_3_1", cloth],
  ].map(([name, source]) => {
    const mesh = new Mesh(geometry, source);
    mesh.name = name;
    root.add(mesh);
    return { mesh, source };
  });
  const uv = geometry.getAttribute("uv");
  const sourceColor = cloth.color.clone();
  let sourceDisposals = 0, cloneDisposals = 0;
  const shared = [geometry, cloth, trim, belt, atlas, shortSkirtWeave()];
  const onSourceDispose = () => sourceDisposals++;
  shared.forEach(part => part.addEventListener("dispose", onSourceDispose));
  let release;
  try {
    release = prepareKaftanPortraitMaterials(root);
    assert.equal(typeof release, "function");
    for (const { mesh, source } of parts.slice(0, 3)) {
      assert.notEqual(mesh.material, source);
      assert.equal(mesh.geometry, geometry);
      const current = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const originals = Array.isArray(source) ? source : [source];
      for (const [i, copy] of current.entries()) {
        copy.addEventListener("dispose", () => cloneDisposals++);
        const worn = originals[i].clone();
        restoreDressMaterial(worn, "medieval-kaftan-04", worn.userData.tintChannel, true);
        assert.equal(copy.map, worn.map);
        assert.equal(copy.normalMap, worn.normalMap);
        assert.deepEqual(copy.normalScale, worn.normalScale);
        assert.deepEqual(copy.color, worn.color);
        assert.equal(copy.roughness, worn.roughness);
        worn.dispose();
      }
    }
    assert.equal(parts[3].mesh.material, cloth, "the court gown is outside this kaftan-only preparation");
    assert.notEqual(parts[0].mesh.material, parts[1].mesh.material, "shared source materials retain separate mutable owners");
    parts[0].mesh.material.color.set("#2546a1");
    assert.deepEqual(cloth.color, sourceColor);
    assert.deepEqual(parts[1].mesh.material.color, sourceColor);
    assert.equal(cloth.map, null);
    assert.equal(cloth.normalScale.x, .7);
    assert.equal(geometry.getAttribute("uv"), uv);
    release();
    release();
    assert.equal(cloneDisposals, 4, "releasing a card is idempotent");
    assert.equal(sourceDisposals, 0, "source materials, geometry and shared textures remain owned by their source");
    for (const { mesh, source } of parts) assert.equal(mesh.material, source);
    assert.equal(prepareKaftanPortraitMaterials(new Group()), undefined);
  } finally {
    release?.();
    shared.forEach(part => part.removeEventListener("dispose", onSourceDispose));
    for (const part of [geometry, cloth, trim, belt, atlas]) part.dispose();
  }
});
