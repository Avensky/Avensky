import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { createServer } from "vite";

let vite, face, villager, catalog;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    define: { __STAGING_ASSET_RELEASE__: "null", __ROOK_DORIAN_ENABLED__: "true" } });
  face = await vite.ssrLoadModule("/src/game/characters/rookFaceColors.ts");
  villager = await vite.ssrLoadModule("/src/game/characters/villagerFace.ts");
  catalog = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
});
test.after(async () => { await vite?.close(); });

function look(appearance = {}) {
  return catalog.characterLook({ id: "jules-okafor", outfit: "night-run",
    appearance: { ...catalog.characterAppearance(null), ...appearance } });
}

function setup() {
  const root = new Group(), source = new MeshStandardMaterial({ color: "#decac3", roughness: .81 });
  source.name = "Rook_SkinFace"; source.map = new Texture(); source.normalMap = new Texture();
  source.normalScale.set(.35, .35);
  const brows = new MeshStandardMaterial({ color: "#b8ada3", alphaTest: .25, roughness: .72 });
  brows.name = "Rook_Brows"; brows.map = new Texture();
  const teeth = new MeshStandardMaterial({ color: "#f7eee4" }); teeth.name = "Rook_Teeth";
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 1.607, .14, .023, 1.607, .13, 0, 1.615, .14], 3));
  const owned = source.clone(), ownedBrows = brows.clone();
  for (const material of [owned, ownedBrows, teeth]) root.add(new Mesh(geometry, material));
  const previous = (shader) => { shader.uniforms.existingActorSetting = { value: 7 }; };
  owned.onBeforeCompile = previous; owned.customProgramCacheKey = () => "existing-native-skin";
  const apply = face.prepareRookFaceColors(root);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
  const browShader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <map_fragment>" };
  owned.onBeforeCompile(shader); ownedBrows.onBeforeCompile(browShader);
  const close = () => { apply.dispose(); geometry.dispose(); for (const material of [source, brows, teeth, owned, ownedBrows]) material.dispose(); source.map.dispose(); source.normalMap.dispose(); brows.map.dispose(); };
  return { apply, source, brows, teeth, owned, ownedBrows, geometry, shader, browShader, close };
}

test("native makeup composes with actor-owned skin effects and keeps authored textures/PBR", () => {
  const a = setup();
  try {
    const originalColor = a.source.color.clone(), originalBrow = a.brows.color.clone();
    const untouchedTeeth = a.teeth.onBeforeCompile;
    a.apply(look({ makeup: "red", eyeshadow: "copper", eyeliner: "cat-eye", brow_color: "blond" }));
    assert.equal(a.shader.uniforms.existingActorSetting.value, 7);
    assert.match(a.owned.customProgramCacheKey(), /^existing-native-skin\|rook-native-makeup-v2$/);
    assert(a.shader.uniforms.rookLipStrength.value > 0);
    assert(a.shader.uniforms.rookShadowStrength.value > 0);
    assert.equal(a.shader.uniforms.rookLinerStyle.value, 2);
    assert.strictEqual(a.owned.map, a.source.map);
    assert.strictEqual(a.owned.normalMap, a.source.normalMap);
    assert(a.owned.normalScale.equals(a.source.normalScale));
    assert.equal(a.owned.roughness, a.source.roughness);
    assert.equal(a.ownedBrows.alphaTest, a.brows.alphaTest);
    assert.strictEqual(a.ownedBrows.map, a.brows.map);
    assert(a.source.color.equals(originalColor)); assert(a.brows.color.equals(originalBrow));
    assert.strictEqual(a.teeth.onBeforeCompile, untouchedTeeth);
  } finally { a.close(); }
});

test("native makeup clears every channel and honors legacy male No makeup saves", async () => {
  const a = setup();
  try {
    a.apply(look({ makeup: "red", eyeshadow: "smoke", eyeliner: "graphic" }));
    for (const makeup of [undefined, "none", "rose"]) {
      a.apply(look({ makeup, eyeshadow: "none", eyeliner: "none" }));
      assert.equal(a.shader.uniforms.rookLipStrength.value, 0, `bare ${makeup}`);
      assert.equal(a.shader.uniforms.rookShadowStrength.value, 0);
      assert.equal(a.shader.uniforms.rookLinerStyle.value, 0);
    }
    // Test the rendering contract independently of when the shared catalog is loaded.
    a.apply({ ...look(), lipstick: "#ad6068", appearance: { ...look().appearance, makeup: "soft-rose" } });
    assert(a.shader.uniforms.rookLipStrength.value > 0, "new Rose pigment is an explicit separate choice");
    assert.equal(a.shader.uniforms.rookLipPigment.value.getHexString(), "ad6068");
    await a.apply.ready();
  } finally { a.close(); }
});

test("brows select a visible pigment once, match hair, and reset the authored tint", () => {
  const a = setup();
  try {
    // The main appearance pipeline tints brows before face channels. The native
    // helper must not multiply the same dark source a second time.
    a.ownedBrows.color.set("#ad8b60");
    a.apply(look({ brow_color: "blond" }));
    assert.equal(a.browShader.uniforms.rookBrowStrength.value, 1);
    assert.equal(a.browShader.uniforms.rookBrowPigment.value.getHexString(), "ad8b60");
    assert(a.ownedBrows.color.equals(a.brows.color));
    const copper = look({ hair_color: "copper", brow_color: "original" });
    a.apply(copper);
    assert(a.browShader.uniforms.rookBrowPigment.value.equals(new Color(copper.hair)));
    a.apply(look());
    assert.equal(a.browShader.uniforms.rookBrowStrength.value, 0);
    assert(a.ownedBrows.color.equals(a.brows.color));
  } finally { a.close(); }
});

test("native face pigment uniforms are isolated between live actors", () => {
  const a = setup(), b = setup();
  try {
    a.apply(look({ makeup: "red", eyeliner: "classic", brow_color: "copper", blush: "peach" }));
    b.apply(look({ makeup: "plum", eyeshadow: "slate", brow_color: "ash", blush: "mauve" }));
    assert.notStrictEqual(a.shader.uniforms.blushPigment.value, b.shader.uniforms.blushPigment.value);
    assert.notStrictEqual(a.shader.uniforms.rookLipStrength, b.shader.uniforms.rookLipStrength);
    assert.notStrictEqual(a.browShader.uniforms.rookBrowPigment.value, b.browShader.uniforms.rookBrowPigment.value);
    const otherLip = b.shader.uniforms.rookLipPigment.value.clone();
    a.apply(look({ makeup: "none", eyeliner: "none" }));
    assert.equal(a.shader.uniforms.rookLipStrength.value, 0);
    assert.equal(a.shader.uniforms.blushStrength.value, 0);
    assert(b.shader.uniforms.blushStrength.value > 0);
    assert(b.shader.uniforms.rookLipStrength.value > 0);
    assert(b.shader.uniforms.rookLipPigment.value.equals(otherLip));
    assert.equal(b.browShader.uniforms.rookBrowStrength.value, 1);
  } finally { a.close(); b.close(); }
});

test("Dorian, Vesper and fallback skin support independent blush and eyeliner changes", () => {
  const liners = ["none", "classic", "cat-eye", "graphic", "flick", "kohl", "azure"];
  for (const rig of ["dorian", "vesper", "fallback"]) {
    const native = rig === "dorian";
    const skin = new MeshStandardMaterial({ name: native ? "Rook_SkinFace" : "MAT_SkinFace" });
    const mesh = new Mesh(undefined, skin);
    const apply = native ? face.prepareRookFaceColors(mesh) : villager.prepareVillagerFaceColors([skin], rig === "vesper");
    try {
      const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
      skin.onBeforeCompile(shader);
      const { blushStrength, blushPigment, rookLinerStyle, linerStyle } = shader.uniforms;
      const liner = native ? rookLinerStyle : linerStyle;
      const version = skin.version;
      for (const option of catalog.CHARACTER_APPEARANCE_OPTIONS.blush) {
        for (const [index, eyeliner] of liners.entries()) {
          const appearance = { ...catalog.characterAppearance(null), blush: option.id, eyeliner };
          const choice = rig === "vesper" ? catalog.DEFAULT_CHARACTER : { id: "jules-okafor", outfit: "night-run" };
          apply(catalog.characterLook({ ...choice, appearance }));
          assert.equal(liner.value, index);
          assert.equal(blushStrength.value > 0, option.id !== "none");
          if (option.color) assert(blushPigment.value.equals(new Color(option.color)));
        }
      }
      apply(look({ blush: "none", eyeliner: "azure" }));
      assert.equal(blushStrength.value, 0);
      assert.equal(liner.value, 6);
      apply(look({ blush: "unknown", eyeliner: "unknown" }));
      assert.equal(blushStrength.value, 0);
      assert.equal(liner.value, 0);
      assert.equal(skin.version, version, "pigment changes reuse the compiled material");
    } finally { apply.dispose(); mesh.geometry.dispose(); skin.dispose(); }
  }
});
