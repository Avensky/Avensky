import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Texture } from "three";
import { createServer } from "vite";

let vite, eyes, native, face, model, catalog, hub, pigment;
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
function look(type, color = "original", female = false) {
  return catalog.characterLook({ id: female ? "mara-vega" : "jules-okafor", outfit: female ? "dockwear" : "night-run",
    appearance: { ...catalog.characterAppearance(null), eye_type: type, eye_color: color } });
}
function shaderFor(material) {
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>\n#include <opaque_fragment>" };
  material.onBeforeCompile(shader);
  return shader;
}
function decodedEyes(t) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url); return { ok: true, blob: async () => new Blob() };
  });
  const previous = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
  t.after(() => { if (previous) globalThis.createImageBitmap = previous; else delete globalThis.createImageBitmap; });
  return requests;
}

test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    define: { __STAGING_ASSET_RELEASE__: "null", __ROOK_DORIAN_ENABLED__: "true" } });
  [eyes, native, face, model, catalog, hub, pigment] = await Promise.all([
    "/src/game/characters/authoredEyes.ts", "/src/game/characters/rookDorian.ts",
    "/src/game/characters/villagerFace.ts", "/src/game/characters/eyeAppearance.ts",
    "/src/game/characters/characterCatalog.ts", "/src/game/hub/hubCharacters.ts", "/src/game/characters/irisPigment.ts",
  ].map(path => vite.ssrLoadModule(path)));
});
test.after(async () => { await vite?.close(); });

test("old eye saves resolve without mutation, and intentional edits preserve the other channel", () => {
  for (const color of [undefined, "original", "blue", "dorian-eye-16"]) {
    const saved = Object.freeze(color ? { eye_color: color } : {});
    const before = JSON.stringify(saved), expectedType = color === "dorian-eye-16" ? color : "original";
    const expectedColor = color === "blue" ? "blue" : "original";
    assert.deepEqual(model.resolveEyeAppearance(saved), { type: expectedType, color: expectedColor });
    assert.equal(JSON.stringify(saved), before, "merely opening the new editor does not migrate a save");
    assert.deepEqual(model.eyeAppearancePatch(saved, "eye_color", "green"), { eye_type: expectedType, eye_color: "green" });
    assert.deepEqual(model.eyeAppearancePatch(saved, "eye_type", "dorian-eye-17"), { eye_type: "dorian-eye-17", eye_color: expectedColor });
  }
  assert.deepEqual(model.resolveEyeAppearance({ eye_type: "original", eye_color: "dorian-eye-02" }), { type: "original", color: "original" });
  assert.deepEqual(model.eyeAppearancePatch({}, "eye_color", "not-a-color"), {});
  assert.deepEqual(model.eyeAppearancePatch({}, "eye_type", "not-a-type"), {});
  assert.equal(model.EYE_TYPES.length, 19);
  assert.equal(model.EYE_COLORS.length, 14);
});

test("both eye channels survive public cosmetics validation, including every legacy eye ID", () => {
  for (const female of [false, true]) {
    const base = { id: female ? "mara-vega" : "jules-okafor", outfit: female ? "dockwear" : "night-run" };
    for (const type of model.EYE_TYPES) for (const color of model.EYE_COLORS) {
      const appearance = { ...catalog.characterAppearance(null), eye_type: type.id, eye_color: color.id };
      const saved = { ...base, appearance }, before = JSON.stringify(saved);
      assert.equal(hub.publicHubCharacter(saved), true, `${base.id}/${type.id}/${color.id}`);
      assert.deepEqual(catalog.characterAppearance(saved), female ? { ...appearance, headwear: "hat" } : appearance);
      assert.equal(JSON.stringify(saved), before);
      assert.equal(look(type.id, color.id, female).iris, model.eyePigmentColor(appearance, female));
    }
    for (const value of [undefined, ...catalog.CHARACTER_APPEARANCE_OPTIONS.eye_color.map(option => option.id)]) {
      const appearance = { ...catalog.characterAppearance(null), ...(value ? { eye_color: value } : {}) };
      assert.equal(hub.publicHubCharacter({ ...base, appearance }), true);
      assert.equal("eye_type" in catalog.characterAppearance({ ...base, appearance }), false);
    }
    for (const field of ["eye_type", "eye_color"]) {
      assert.equal(hub.publicHubCharacter({ ...base, appearance: { ...catalog.characterAppearance(null), [field]: "unknown" } }), false);
    }
  }
});

test("color changes reuse a decoded type and pending types apply only their latest pigment", async () => {
  const requests = [], shown = [], cache = eyes.createEyeTextureCache(url => {
    const request = { url, ...deferred() }; requests.push(request); return request.promise;
  });
  const select = eyes.createAuthoredEyeSelection((texture, value) => shown.push({ texture, ...model.resolveEyeAppearance(value.appearance) }),
    value => shown.push(model.resolveEyeAppearance(value.appearance)), cache);
  const gray = new Texture(), slit = new Texture();
  select(look("dorian-eye-02", "blue")); await Promise.resolve();
  select(look("dorian-eye-02", "green"));
  requests[0].resolve(gray); await select.ready();
  assert.deepEqual(shown.at(-1), { texture: gray, type: "dorian-eye-02", color: "green" });
  select(look("dorian-eye-02", "obsidian"));
  assert.equal(requests.length, 1, "recoloring does not replace or re-decode the iris texture");
  assert.deepEqual(shown.at(-1), { texture: gray, type: "dorian-eye-02", color: "obsidian" });
  select(look("dorian-eye-16", "obsidian")); await Promise.resolve(); const stale = select.ready();
  select(look("dorian-eye-17", "blue")); await Promise.resolve();
  select(look("dorian-eye-17", "gray"));
  requests[2].resolve(slit); await select.ready();
  const staleTexture = new Texture(); let disposed = false; staleTexture.addEventListener("dispose", () => { disposed = true; });
  requests[1].resolve(staleTexture); await stale;
  assert.equal(disposed, true);
  assert.deepEqual(shown.at(-1), { texture: slit, type: "dorian-eye-17", color: "gray" });
  select(look("original", "gray"));
  assert.deepEqual(shown.at(-1), { type: "original", color: "gray" });
  select.dispose();
});

test("Rook recolors the chosen original texture without replacing its normal, pupil or sclera masks", async t => {
  const requests = decodedEyes(t);
  const original = new Texture(), normal = new Texture();
  const material = new MeshStandardMaterial({ map: original, normalMap: normal }); material.userData.appearanceRole = "iris";
  const root = new Group(), geometry = new SphereGeometry(); root.add(new Mesh(geometry, material));
  const select = native.prepareRookIrisColors(root), shader = shaderFor(material);
  t.after(() => { select.dispose(); geometry.dispose(); material.dispose(); original.dispose(); normal.dispose(); });
  select(look("dorian-eye-02")); await select.ready();
  const chosen = material.map;
  assert.notEqual(chosen, original);
  assert.equal(shader.uniforms.rookIrisStrength.value, 0, "Original color uses the authored pixels exactly");
  select(look("dorian-eye-02", "blue"));
  assert.equal(material.map, chosen); assert.equal(material.normalMap, normal); assert.equal(requests.length, 1);
  assert.equal(shader.uniforms.rookIrisStrength.value, 1);
  assert.equal(shader.uniforms.rookIrisColor.value.getHexString(), "4c8db8");
  assert.equal(shader.uniforms.rookIrisReference.value.getHexString(), eyes.authoredEye("dorian-eye-02").color.slice(1));
  assert.equal(shader.uniforms.rookIrisNeutral.value, 1, "the gray iris accepts pigment too");
  assert.match(shader.fragmentShader, /irisMask \* rookIrisStrength/);
  assert.match(shader.fragmentShader, /vRookEyeBind\.z/);
  select(look("dorian-eye-02"));
  assert.equal(material.map, chosen); assert.equal(shader.uniforms.rookIrisStrength.value, 0);
  select(look("original", "blue"));
  assert.equal(material.map, original); assert.equal(shader.uniforms.rookIrisStrength.value, 1);
  assert.equal(shader.uniforms.rookIrisNeutral.value, 0, "native neutral highlights remain excluded");
  select(look("original"));
  assert.equal(material.map, original); assert.equal(material.normalMap, normal);
  assert.equal(shader.uniforms.rookIrisStrength.value, 0);
});

test("Vesper retains its shared face atlas while independently recoloring an authored eye pattern", async t => {
  const requests = decodedEyes(t), original = new Texture(), normal = new Texture();
  const material = new MeshStandardMaterial({ map: original, normalMap: normal }); material.name = "MAT_Details";
  const select = face.prepareVillagerFaceColors([material], true), shader = shaderFor(material);
  t.after(() => { select.dispose(); material.dispose(); original.dispose(); normal.dispose(); });
  select(look("dorian-eye-17", "blue", true)); await select.ready();
  const chosen = shader.uniforms.authoredEyeMap.value;
  assert.equal(shader.uniforms.authoredEyeStrength.value, 1);
  assert.equal(shader.uniforms.authoredEyeTintStrength.value, 1);
  assert.equal(shader.uniforms.faceTint.value.getHexString(), "4c8db8");
  select(look("dorian-eye-17", "green", true));
  assert.equal(shader.uniforms.authoredEyeMap.value, chosen); assert.equal(requests.length, 1);
  assert.equal(shader.uniforms.faceTint.value.getHexString(), model.eyePigmentColor({ eye_type: "dorian-eye-17", eye_color: "green" }, true).slice(1));
  select(look("dorian-eye-17", "original", true));
  assert.equal(shader.uniforms.authoredEyeTintStrength.value, 0);
  assert.equal(shader.uniforms.authoredEyeMap.value, chosen);
  assert.equal(material.map, original); assert.equal(material.normalMap, normal);
  select(look("original", "original", true));
  assert.equal(shader.uniforms.authoredEyeStrength.value, 0);
  assert.equal(shader.uniforms.authoredEyeMap.value, null);
});

test("authored neutral iris pigments change color while preserving black pupils, white glints, alpha and fiber ordering", () => {
  const source = new Uint8ClampedArray([[0, 0, 0, 255], [2, 2, 2, 128], [60, 60, 60, 255], [100, 100, 100, 100],
    [141, 146, 147, 255], [180, 180, 180, 64], [255, 255, 255, 17]].flat());
  const copy = source.slice(), tinted = pigment.tintIrisPixels(source, "#4c8db8", "#8d9293", true);
  assert.deepEqual(source, copy);
  assert.deepEqual(tinted.slice(0, 8), source.slice(0, 8));
  assert.deepEqual(tinted.slice(-4), source.slice(-4));
  assert.deepEqual([...tinted.slice(16, 19)], [76, 141, 184]);
  for (const offset of [8, 12, 20]) assert.ok(tinted[offset + 2] > tinted[offset], "neutral fibers also become blue");
  for (let channel = 0; channel < 3; channel++) {
    for (const offset of [12, 16, 20]) assert.ok(tinted[offset + channel] > tinted[offset - 4 + channel]);
  }
  for (let offset = 3; offset < source.length; offset += 4) assert.equal(tinted[offset], source[offset]);
  assert.deepEqual(pigment.tintIrisPixels(source, "#8d9293", "#8d9293", true), source);
});
