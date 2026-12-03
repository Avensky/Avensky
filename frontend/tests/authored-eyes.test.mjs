import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Color, Group, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, Texture } from "three";
import { createServer } from "vite";

let vite, eyes, face, skins, catalog, native;
const look = id => ({ appearance: { eye_color: id, skin: "original", hair_color: "original" }, iris: "#4c8db8", hair: "#34262b" });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
function trackedTexture() {
  const texture = new Texture({ close() { this.closed++; }, closed: 0 });
  texture.disposals = 0;
  texture.addEventListener("dispose", () => texture.disposals++);
  return texture;
}
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    define: { __STAGING_ASSET_RELEASE__: "null" } });
  eyes = await vite.ssrLoadModule("/src/game/characters/authoredEyes.ts");
  face = await vite.ssrLoadModule("/src/game/characters/villagerFace.ts");
  skins = await vite.ssrLoadModule("/src/game/characters/skinPigments.ts");
  catalog = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
  native = await vite.ssrLoadModule("/src/game/characters/rookDorian.ts");
});
test.after(async () => { await vite?.close(); });

test("the entire authored eye set and natural saved appearance IDs remain selectable", () => {
  assert.equal(eyes.AUTHORED_EYES.length, 18);
  assert.equal(new Set(eyes.AUTHORED_EYES.map(row => row.id)).size, 18);
  const choices = catalog.CHARACTER_APPEARANCE_OPTIONS.eye_color;
  for (const row of eyes.AUTHORED_EYES) {
    assert.equal(choices.find(choice => choice.id === row.id)?.label, row.label);
    assert.match(row.url, /^\/textures\/characters\/eyes\/dorian-eye-\d{2}\.v1\.webp$/);
  }
  for (const id of ["brown", "hazel", "green", "blue", "gray", "dark-walnut", "storm-blue", "obsidian", "espresso", "charcoal", "pine", "midnight", "plum"]) {
    assert.ok(choices.some(choice => choice.id === id && !choice.legacy), `${id} remains a visible natural color`);
    const saved = { id: "jules-okafor", outfit: "night-run", appearance: { ...catalog.characterAppearance(null), eye_color: id } };
    assert.equal(catalog.characterAppearance(saved).eye_color, id);
  }
  assert.equal(choices[0].id, "original");
  assert.deepEqual(eyes.AUTHORED_EYES.slice(0, 3).map(row => row.style), ["natural", "natural", "natural"]);
});

test("the eye selector offers natural colors and authored textures while preserving the saved choice", async () => {
  const { CreatorColors } = await vite.ssrLoadModule("/src/game/welcome/CreatorColors.tsx");
  function render(id) {
    const choice = { id: "jules-okafor", outfit: "night-run", appearance: { ...catalog.characterAppearance(null), eye_color: id } };
    return renderToStaticMarkup(createElement(CreatorColors, { step: "eyes", choice, busy: false,
      onChoice() { assert.fail("Opening the eye selector must not change the saved appearance"); } }));
  }
  const original = render("original");
  assert.equal((original.match(/data-eye-texture=/g) ?? []).length, 18);
  assert.ok(original.includes('data-creator-option="obsidian"'));
  assert.ok(original.includes("Natural colors"));
  assert.ok(original.includes("Character eye textures"));
  assert.ok(original.indexOf('data-creator-option="obsidian"') < original.indexOf('data-creator-option="dorian-eye-02"'),
    "natural colors are grouped before authored variants");
  assert.ok(original.includes('aria-label="Ember slit"'));
  assert.ok(original.includes('/textures/characters/eyes/dorian-eye-17.v1.webp'));
  const saved = render("obsidian");
  const savedButton = saved.match(/<[^>]*data-creator-option="obsidian"[^>]*>/)?.[0];
  assert.ok(savedButton?.includes('aria-pressed="true"'));
  assert.equal((saved.match(/data-eye-texture=/g) ?? []).length, 18);
  assert.ok(saved.includes('data-creator-option="hazel"'));
});

test("actors share decoded eye textures without disposing another actor's active choice", async () => {
  let loads = 0;
  const image = trackedTexture();
  const cache = eyes.createEyeTextureCache(async () => { loads++; return image; });
  const first = cache.acquire("same"), second = cache.acquire("same");
  assert.equal(await first.texture, await second.texture);
  assert.equal(loads, 1);
  first.release(); first.release();
  assert.equal(image.disposals, 0);
  second.release();
  assert.equal(image.disposals, 1);
  assert.equal(image.image.closed, 1);
});

test("a stale request never replaces a newer selection; failures keep valid eyes visible", async () => {
  const pending = new Map();
  const cache = eyes.createEyeTextureCache(url => {
    const request = deferred(); pending.set(url, request); return request.promise;
  });
  const shown = [];
  const choose = eyes.createAuthoredEyeSelection(texture => shown.push(texture), value => shown.push(value.appearance.eye_color), cache);
  choose(look("original"));
  choose(look("dorian-eye-02")); await Promise.resolve();
  const staleReady = choose.ready();
  choose(look("dorian-eye-14")); await Promise.resolve();
  const blue = trackedTexture(), stale = trackedTexture();
  pending.get(eyes.authoredEye("dorian-eye-14").url).resolve(blue);
  await choose.ready();
  pending.get(eyes.authoredEye("dorian-eye-02").url).resolve(stale);
  await staleReady;
  assert.deepEqual(shown, ["original", blue]);
  assert.equal(stale.disposals, 1);
  choose(look("dorian-eye-18")); await Promise.resolve();
  pending.get(eyes.authoredEye("dorian-eye-18").url).reject(new Error("storage unavailable"));
  await choose.ready();
  assert.equal(shown.at(-1), blue);
  assert.equal(blue.disposals, 0);
  choose(look("obsidian"));
  assert.equal(shown.at(-1), "obsidian");
  assert.equal(blue.disposals, 1);
  choose.dispose(); choose.dispose();
});

test("disposal and returning to Character default cancel pending work without actor cross-talk", async () => {
  const request = deferred(), texture = trackedTexture();
  const cache = eyes.createEyeTextureCache(() => request.promise);
  let first = "original", second = "original";
  const one = eyes.createAuthoredEyeSelection(value => { first = value; }, value => { first = value.appearance.eye_color; }, cache);
  const two = eyes.createAuthoredEyeSelection(value => { second = value; }, value => { second = value.appearance.eye_color; }, cache);
  one(look("dorian-eye-02")); two(look("dorian-eye-02"));
  one(look("original")); one.dispose();
  request.resolve(texture); await two.ready();
  assert.equal(first, "original");
  assert.equal(second, texture);
  assert.equal(texture.disposals, 0);
  two.dispose();
  assert.equal(texture.disposals, 1);
  one(look("blue"));
  assert.equal(first, "original");
});

test("worker-compatible decoding retains glTF image orientation and linear-light texture sampling", async t => {
  let settings, requested;
  const bitmap = { close() {} };
  t.mock.method(globalThis, "fetch", async url => { requested = url; return { ok: true, blob: async () => new Blob(["original bytes"]) }; });
  const previous = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async (_blob, options) => { settings = options; return bitmap; };
  t.after(() => { if (previous) globalThis.createImageBitmap = previous; else delete globalThis.createImageBitmap; });
  const texture = await eyes.loadEyeTexture(eyes.AUTHORED_EYES[0].url);
  assert.equal(requested, eyes.AUTHORED_EYES[0].url);
  assert.deepEqual(settings, { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  assert.equal(texture.colorSpace, SRGBColorSpace);
  assert.equal(texture.flipY, false);
  assert.equal(texture.image, bitmap);
  texture.dispose();
});

test("Vesper samples the original iris without replacing its shared details atlas or saved legacy dye", async t => {
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, blob: async () => new Blob() }));
  const previous = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ close() {} });
  t.after(() => { if (previous) globalThis.createImageBitmap = previous; else delete globalThis.createImageBitmap; });
  const atlas = new Texture(), normal = new Texture();
  const iris = new MeshStandardMaterial({ map: atlas, normalMap: normal }); iris.name = "MAT_Details";
  const cornea = new MeshStandardMaterial({ opacity: .8, envMapIntensity: 1.2 }); cornea.name = "MAT_Cornea";
  const apply = face.prepareVillagerFaceColors([iris, cornea], true);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>\n#include <opaque_fragment>" };
  iris.onBeforeCompile(shader);
  assert.ok(Math.abs(shader.uniforms.authoredEyeFront.value - .0855) < 1e-10);
  const maleIris = new MeshStandardMaterial(); maleIris.name = "MAT_Eyes";
  const applyMale = face.prepareVillagerFaceColors([maleIris], false);
  const maleShader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>\n#include <opaque_fragment>" };
  maleIris.onBeforeCompile(maleShader);
  assert.equal(iris.customProgramCacheKey(), maleIris.customProgramCacheKey());
  assert.equal(shader.fragmentShader, maleShader.fragmentShader, "A shared program key needs identical GLSL for both stock rigs");
  assert.ok(maleShader.uniforms.authoredEyeFront.value > shader.uniforms.authoredEyeFront.value);
  const root = new Group(), mesh = new Mesh(new SphereGeometry(), iris); root.add(mesh);
  apply({ ...look("obsidian"), iris: "#101014" });
  assert.equal(shader.uniforms.authoredEyeStrength.value, 0);
  assert.equal(shader.uniforms.faceTint.value.getHexString(), "101014");
  assert.ok(cornea.opacity < .2);
  apply(look("dorian-eye-17"));
  await eyes.waitForAuthoredEyes(root);
  assert.equal(shader.uniforms.authoredEyeStrength.value, 1);
  assert.equal(shader.uniforms.authoredEyeMap.value.colorSpace, SRGBColorSpace);
  assert.equal(iris.map, atlas);
  assert.equal(iris.normalMap, normal);
  assert.equal(cornea.opacity, .8);
  assert.equal(cornea.envMapIntensity, 1.2);
  apply(look("original"));
  assert.equal(shader.uniforms.authoredEyeStrength.value, 0);
  assert.equal(shader.uniforms.authoredEyeMap.value, null);
  assert.equal(iris.map, atlas);
  eyes.disposeAuthoredEyes(root);
  applyMale.dispose(); maleIris.dispose();
  mesh.geometry.dispose(); iris.dispose(); cornea.dispose(); atlas.dispose(); normal.dispose();
});

test("new light complexions lift skin detail while preserving old IDs and non-skin materials", () => {
  const source = new MeshStandardMaterial(); source.userData.appearanceRole = "skin";
  const actor = source.clone();
  const shirt = new MeshStandardMaterial({ color: "#334455" }); shirt.userData.appearanceRole = "shirt";
  const actorShirt = shirt.clone();
  for (const id of ["alabaster", "pearl", "ivory", "light-rose", "light-peach"]) {
    assert.ok(catalog.CHARACTER_APPEARANCE_OPTIONS.skin.some(option => option.id === id));
    const color = new Color();
    assert.equal(skins.applyLightSkinTone(color, id, source.color), true);
    assert.ok(Math.min(color.r, color.g, color.b) > 1, id + " actually lightens the authored albedo");
    native.applyRookDorianColors([[source, actor], [shirt, actorShirt]], {
      ...look("original"), outfit: { id: "night-run" }, appearance: { ...look("original").appearance, skin: id, color: "original" },
    });
    assert.deepEqual(actor.color, color);
    assert.deepEqual(actorShirt.color, shirt.color);
    assert.deepEqual(source.color, new Color());
  }
  const old = new Color("#85513c"), before = old.clone();
  assert.equal(skins.applyLightSkinTone(old, "deep", source.color), false);
  assert.deepEqual(old, before);
});
