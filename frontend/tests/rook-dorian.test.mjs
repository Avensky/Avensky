import assert from "node:assert/strict";
import test from "node:test";
import { Bone, Box3, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, ShaderLib, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3 } from "three";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";

const preferred = "/models/characters/male/rook/rook-dorian.v1.glb";
const fallback = "/models/characters/male/rook/rook.garage.glb";
let vite, native, catalog, pieces, previews, portraits, visual, face;
test.before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    define: { __ROOK_DORIAN_ENABLED__: "true", __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["dorian-original-06"]), __ROOK_MODEL_URL__: JSON.stringify(preferred),
      __ROOK_PORTRAIT_URL__: JSON.stringify(preferred), __CHARACTER_MODEL_FALLBACKS__: JSON.stringify({ [preferred]: fallback }),
      __STAGING_ASSET_RELEASE__: "null" } });
  native = await vite.ssrLoadModule("/src/game/characters/rookDorian.ts");
  catalog = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
  pieces = await vite.ssrLoadModule("/src/game/characters/clothingPieces.ts");
  previews = await vite.ssrLoadModule("/src/game/characters/wardrobePreviewAssets.ts");
  portraits = await vite.ssrLoadModule("/src/game/characters/portraitRendering.ts");
  visual = await vite.ssrLoadModule("/src/game/characters/rookVisualState.ts");
  face = await vite.ssrLoadModule("/src/game/characters/villagerFace.ts");
});
test.after(async () => { await vite?.close(); });

function actor() {
  const scene = new Group(), root = new Group(); scene.add(root);
  root.userData = { avenskyRig: "rook-dorian-v1", characterId: "jules-okafor", characterFamily: "dorian",
    fullBody: true, wardrobeBundle: "rook-starter-v1", faceFit: { x: .028, y: 1.63, z: .13, radius: .0066, lip: 1.57 } };
  const bones = ["pelvis", "spine_02", "head", ...["l", "r"].flatMap(side =>
    ["upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].map(name => `${name}_${side}`))].map(name => {
      const bone = new Bone(); bone.name = name; root.add(bone); return bone;
    });
  const skeleton = new Skeleton(bones);
  function part(name, role, extras = {}) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, .1, 0, 0, 0, .1, 0], 3));
    geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Array(12).fill(0), 4));
    geometry.setAttribute("skinWeight", new Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0], 4));
    const material = new MeshStandardMaterial(); material.userData.appearanceRole = role;
    const mesh = new SkinnedMesh(geometry, material); mesh.name = name; mesh.userData = extras; mesh.bind(skeleton); root.add(mesh); return mesh;
  }
  for (const coverage of ["visible", "shirt", "pants", "shoes"]) part(`body-${coverage}`, "skin", {
    bodyPart: true, ...(coverage === "visible" ? {} : { coverageGroup: coverage }),
  });
  for (const piece of native.ROOK_STARTER_PIECES) part(`Rook_${piece}`, piece, { clothingPiece: piece });
  for (const role of ["hair", "iris", "teeth"]) part(role, role);
  const head = part("face", "skin");
  head.morphTargetDictionary = { eyeBlinkLeft: 0, eyeBlinkRight: 1, mouthSmileLeft: 2, mouthSmileRight: 3,
    browInnerUp: 4, browOuterUpLeft: 5, browOuterUpRight: 6 };
  head.morphTargetInfluences = new Array(7).fill(0);
  return scene;
}

function rookChoice(appearance = {}) {
  return { id: "jules-okafor", outfit: "night-run", appearance: { ...catalog.characterAppearance(null), ...appearance } };
}

test("hair palettes normalize stock atlas tint and preserve native Rook fitted hair", async () => {
  const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
  const palette = { base: "#af844f", roots: "#66462f", highlights: "#e5bf81", tips: "#cfa366", highlightStrength: .5, tipBlend: .72 };
  for (const [label, female, fitted] of [["stock Vesper", true, false], ["legacy Rook", false, false], ["native Rook", false, true]]) {
    const scene = actor(), bundled = scene.getObjectByName("hair"), head = scene.getObjectByName("face");
    if (!fitted) delete scene.children[0].userData.avenskyRig;
    bundled.name = fitted ? "Rook_Hair_Coat" : "HAIR_HAIR20";
    bundled.material.name = "MAT_Hair";
    bundled.material.color.set("#593b25");
    bundled.material.map = new Texture();
    let hairSource;
    if (fitted) {
      head.name = "Rook_Head";
      hairSource = new Group(); hairSource.name = "Rook_Amber";
      const hair = bundled.clone(false);
      hair.name = "Fitted hair";
      hair.material = bundled.material.clone();
      hair.material.name = "Fitted hair atlas";
      hairSource.add(hair);
    }
    const source = fitted ? hairSource.children[0].material : bundled.material;
    const sourceColor = source.color.clone(), sourceMap = source.map;
    const model = prepareVillager(scene, { female, hairSource });
    try {
      assert.equal(Boolean(model.rookDorian), fitted, label);
      if (fitted) {
        assert(model.fittedHair?.visible, "native rig binds the fitted hairstyle");
        assert.equal(model.root.getObjectByName("Rook_Hair_Coat").visible, false);
      }
      const material = fitted ? model.fittedHair.children[0].material : model.materials.get(source);
      assert.notStrictEqual(material, source, `${label} owns its dyed material`);
      assert(model.hairDyes.has(material), `${label} installs the actual atlas dye shader`);
      const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <color_fragment>" };
      material.onBeforeCompile(shader);
      const choice = female ? catalog.DEFAULT_CHARACTER : rookChoice();
      const apply = appearance => applyVillagerLook(model, catalog.characterLook({ ...choice,
        appearance: { ...catalog.characterAppearance(choice), ...appearance } }));
      for (const selected of [palette, undefined, { ...palette, base: "#6287aa" }]) {
        apply({ hair_color: selected ? "copper" : "original", hair_palette: selected });
        assert.equal(material.color.getHexString(), selected ? "ffffff" : sourceColor.getHexString(),
          `${label} applies atlas normalization after all legacy material tints and restores the authored tint on reset`);
        assert.equal(shader.uniforms.avenskyHairOriginal.value, Number(!selected), `${label} switches original pigment`);
        if (selected) assert.equal(shader.uniforms.avenskyHairBase.value.getHexString(), selected.base.slice(1), `${label} updates its shader palette`);
        assert(source.color.equals(sourceColor), `${label} keeps the loader's source tint immutable`);
        assert.strictEqual(material.map, sourceMap, `${label} reuses the immutable atlas`);
      }
    } finally {
      model.dispose();
      const geometries = new Set(), materials = new Set(), skeletons = new Set();
      for (const root of [scene, hairSource]) root?.traverse(part => {
        if (!(part instanceof SkinnedMesh)) return;
        geometries.add(part.geometry); materials.add(part.material); skeletons.add(part.skeleton);
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      skeletons.forEach(skeleton => skeleton.dispose());
      sourceMap.dispose();
    }
  }
});

test("Rook accepts only a complete tagged body, native face and starter wardrobe", () => {
  const complete = actor();
  assert.equal(native.acceptsRookModel(preferred, complete), true);
  const incomplete = actor(); incomplete.getObjectByName("Rook_belt").removeFromParent();
  assert.equal(native.acceptsRookModel(preferred, incomplete), false);
  assert.equal(native.acceptsRookModel(preferred, new Group()), false);
  assert.equal(native.acceptsRookModel(fallback, new Group()), true);
  const noAnchors = actor(); delete noAnchors.children[0].userData.faceFit;
  assert.equal(native.acceptsRookModel(preferred, noAnchors), false, "native face attachments need authored anchors");
  const noFace = actor(); noFace.getObjectByName("face").morphTargetDictionary = {};
  assert.equal(native.acceptsRookModel(preferred, noFace), false, "missing facial animation is not promoted");
  const noHand = actor(); noHand.getObjectByName("hand_l").removeFromParent();
  assert.equal(native.acceptsRookModel(preferred, noHand), false, "player IK needs the canonical hand chain");
  native.prepareRookDorian(complete);
  assert.equal(complete.getObjectByName("body-visible").visible, true);
  for (const name of ["shirt", "pants", "shoes"]) assert.equal(complete.getObjectByName(`body-${name}`).visible, false);
  assert.equal(complete.getObjectByName("body-shirt").geometry.getAttribute("position").count, 3, "covered skin is retained");
});

test("native starter pieces and legacy shirt dyes preserve the character and outfit IDs", () => {
  const choice = { id: "jules-okafor", outfit: "night-run", appearance: { ...catalog.characterAppearance(null),
    item_colors: { "night-run:coat": { color: "#112233", trim: "#445566" }, "race-crew:coat": { color: "#abcdef" } } } };
  assert.deepEqual(pieces.wornClothing(choice), ["shirt", "pants", "belt", "shoes"]);
  assert.equal(pieces.clothingColors(catalog.characterLook(choice), "shirt").color, "#112233");
  const edited = pieces.withClothingColors(choice, "shirt", { color: "#123456" });
  assert.equal(edited.id, choice.id); assert.equal(edited.outfit, choice.outfit);
  assert.equal(pieces.clothingColors(catalog.characterLook(edited), "coat").color, "#123456", "legacy fallback consumes the same dye");
  assert.equal(edited.appearance.item_colors["night-run:coat"], undefined);
  assert.equal(edited.appearance.item_colors["race-crew:coat"].color, "#abcdef");
  const reset = pieces.withClothingColors(edited, "shirt", undefined);
  assert.equal(pieces.clothingColors(catalog.characterLook(reset), "shirt"), undefined);
  assert.equal(pieces.clothingColors(catalog.characterLook(reset), "coat"), undefined);
  assert.equal(reset.appearance.item_colors["race-crew:coat"].color, "#abcdef");
});

test("partial saved top dyes agree across native materials, controls and legacy fallback", () => {
  const choice = rookChoice({ item_colors: {
    "night-run:coat": { color: "#112233", accent: "#445566" },
    "night-run:shirt": { accent: "#778899" },
    "race-crew:coat": { color: "#abcdef" },
  } });
  const look = catalog.characterLook(choice);
  assert.deepEqual(pieces.clothingColors(look, "shirt"), { color: "#112233", accent: "#778899" });
  assert.equal(native.rookStarterColor(look, "shirt"), "#112233");
  const source = new MeshStandardMaterial({ color: "#525b63", roughness: .72 });
  source.userData.appearanceRole = "shirt";
  const material = source.clone();
  native.applyRookDorianColors([[source, material]], look);
  assert.equal(material.color.getHexString(), "112233");
  assert.equal(source.color.getHexString(), "525b63", "authored source material stays immutable");
  assert.equal(material.roughness, .72, "dye preserves authored PBR values");
  const legacyEdit = pieces.withClothingColors(choice, "coat", { color: "#123456" });
  assert.deepEqual(pieces.clothingColors(catalog.characterLook(legacyEdit), "shirt"), { color: "#123456", accent: "#778899" });
  assert.equal(legacyEdit.appearance.item_colors["night-run:shirt"], undefined);
  const reset = pieces.withClothingColors(choice, "shirt", undefined);
  native.applyRookDorianColors([[source, material]], catalog.characterLook(reset));
  assert(material.color.equals(source.color), "Reset returns to the authored shirt, without re-exposing the legacy dye");
  assert.equal(reset.appearance.item_colors["race-crew:coat"].color, "#abcdef");
  source.dispose(); material.dispose();
});

test("native pigment follows the texture iris under morphs, independent of socket and culling bounds", () => {
  const root = actor(), eye = root.getObjectByName("iris");
  root.userData.rookFaceFit = { x: .028, y: 1.6685, z: .1323, radius: .0066, lip: 1.607 };
  eye.geometry.setAttribute("position", new Float32BufferAttribute([
    -.028, 1.6685, .1323, .028, 1.6685, .1323, 0, 1.6557, .1066, 0, 1.6813, .1066,
  ], 3));
  // glTF eye-look targets conservatively extend the culling box beyond the
  // current eyeball. A cutoff taken from that box would tint no fragments.
  eye.geometry.boundingBox = new Box3(new Vector3(-.0495, 1.6525, .0997), new Vector3(.0477, 1.6845, .1392));
  const bounds = eye.geometry.boundingBox.clone();
  const apply = native.prepareRookIrisColors(root);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
  eye.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /vMapUv - vec2\(0.5\)/);
  assert.match(shader.fragmentShader, /irisTintCoverage\(radial\)/);
  assert.doesNotMatch(shader.fragmentShader, /vRookEyeBind\.[yz]/, "neither the bulb bounds nor the socket position drives the pigment mask");
  assert(eye.geometry.boundingBox.equals(bounds), "shared geometry keeps its conservative morph bounds");
  apply(catalog.characterLook(rookChoice({ eye_color: "blue" })));
  assert.equal(shader.uniforms.rookIrisStrength.value, 1);
  assert.equal(shader.uniforms.rookIrisColor.value.getHexString(), "4c8db8");
  apply(catalog.characterLook(rookChoice({ eye_color: "original" })));
  assert.equal(shader.uniforms.rookIrisStrength.value, 0, "original restores authored iris pigment");
});

test("Rook's eye glow follows each final eyelid weight, including paused winks", () => {
  const root = actor(), face = root.getObjectByName("face"), eye = root.getObjectByName("iris");
  face.material.name = "Rook_SkinFace";
  const apply = native.prepareRookIrisColors(root);
  const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
  eye.material.onBeforeCompile(shader);
  apply(catalog.characterLook(rookChoice({ eye_effect: "soft-glow" })));
  for (const [left, right] of [[1, 0], [0, 1], [1, 1], [0, 0]]) {
    face.morphTargetInfluences[0] = left;
    face.morphTargetInfluences[1] = right;
    eye.material.onBeforeRender();
    assert.deepEqual(shader.uniforms.eyeOpen.value.toArray(), [1 - left, 1 - right]);
  }
  apply.dispose();
});

test("gameplay retains the previous actor until a complete replacement or fallback is ready", () => {
  const look = catalog.characterLook(rookChoice());
  const oldScene = new Group(), previous = { look, scene: oldScene, garments: [] };
  const resolve = sources => previews.resolveWardrobePreview({ preferredUrl: preferred, look, kind: "garage",
    villageKind: "garage", sources, previous });
  const pending = resolve({});
  assert.strictEqual(pending.preview, previous);
  assert.deepEqual(pending.pendingUrls, [preferred]);
  const invalid = resolve({ [preferred]: new Group() });
  assert.strictEqual(invalid.preview, previous);
  assert.deepEqual(invalid.pendingUrls, [fallback]);
  assert.equal(invalid.unavailable, false);
  const stock = new Group();
  const recovered = resolve({ [preferred]: null, [fallback]: stock });
  assert.strictEqual(recovered.preview.scene, stock);
  assert.deepEqual(recovered.pendingUrls, []);
  const unavailable = resolve({ [preferred]: new Group(), [fallback]: null });
  assert.strictEqual(unavailable.preview, previous);
  assert.equal(unavailable.unavailable, true);
  const replacement = actor(), ready = resolve({ [preferred]: replacement });
  assert.strictEqual(ready.preview.scene, replacement);
  assert.equal(ready.unavailable, false);
});

test("a failed starter garment cannot strand the wardrobe on the outgoing character or legacy rig", () => {
  const look = catalog.characterLook({ ...rookChoice(), outfit: "dorian-original-06" });
  const outfitUrl = "/models/characters/male/wardrobe/dorian/dorian-original-06.v1.glb";
  const outgoing = { look: catalog.characterLook(catalog.DEFAULT_CHARACTER), scene: new Group(), garments: [] };
  const native = actor(), legacy = new Group();
  const resolve = (sources, previous) => previews.resolveWardrobePreview({
    preferredUrl: preferred, look, kind: "garage", villageKind: "garage", sources, previous,
  });
  const loading = resolve({ [preferred]: native }, outgoing);
  assert.deepEqual(loading.pendingUrls, [outfitUrl]);
  assert.equal(loading.preview, outgoing);
  const recovered = resolve({ [preferred]: native, [outfitUrl]: null }, outgoing);
  assert.equal(recovered.unavailable, true);
  assert.equal(recovered.preview.scene, native);
  assert.deepEqual(recovered.preview.garments, []);
  const fallbackReady = resolve({ [preferred]: null, [fallback]: legacy }, outgoing);
  assert.deepEqual(fallbackReady.pendingUrls, []);
  assert.equal(fallbackReady.preview.scene, legacy);
  assert.equal(fallbackReady.unavailable, true);
  const nativeReady = resolve({ [preferred]: native, [outfitUrl]: null }, fallbackReady.preview);
  assert.equal(nativeReady.preview.scene, native);
  const previousFit = { look: catalog.characterLook(rookChoice()), scene: native, garments: [] };
  assert.equal(resolve({ [preferred]: native, [outfitUrl]: null }, previousFit).preview, previousFit);
});

test("portraits fall back after both decode failure and an incomplete decoded replacement", async () => {
  for (const failure of [new Error("decode failed"), new Group()]) {
    const requested = [], stock = new Group();
    const loader = { loadAsync: async url => {
      requested.push(url);
      if (url === preferred) {
        if (failure instanceof Error) throw failure;
        return { scene: failure };
      }
      return { scene: stock };
    } };
    assert.strictEqual(await portraits.loadPortraitAsset(loader, preferred), stock);
    assert.deepEqual(requested, [preferred, fallback]);
  }
  const nativeScene = actor(), requested = [];
  assert.strictEqual(await portraits.loadPortraitAsset({ loadAsync: async url => {
    requested.push(url); return { scene: nativeScene };
  } }, preferred), nativeScene);
  assert.deepEqual(requested, [preferred]);
});

test("native facial targets cover every authored primitive and apply the root ground lift once", () => {
  const scene = actor(), root = scene.children[0]; root.position.y = .04;
  const eyelids = scene.getObjectByName("face").clone(); eyelids.name = "eyelids"; root.add(eyelids);
  native.prepareRookDorian(scene);
  const fit = face.driverEyeFit(scene, false);
  assert(Math.abs(fit.y - 1.67) < 1e-9); assert(Math.abs(fit.lip - 1.61) < 1e-9);
  assert.equal(face.driverFaceTargets(scene, "blink").length, 4);
  assert.equal(face.driverFaceTargets(scene, "smile").length, 4);
  assert.equal(face.driverFaceTargets(scene, "brow").length, 6);
  for (const { mesh, index } of face.driverFaceTargets(scene, "blink")) mesh.morphTargetInfluences[index] = 1;
  assert.deepEqual(eyelids.morphTargetInfluences.slice(0, 4), [1, 1, 0, 0]);
  assert.equal(face.driverFaceTargets(scene, "soft-contour").length, 0, "Vesper face geometry is not added to the native head");
});

test("actual Rook capability changes presentation without migrating saved choices", () => {
  const choice = { ...rookChoice(), removedClothing: ["top", "pants"], appearance: {
    ...catalog.characterAppearance(null), headwear: "hat", glasses: "none",
  } };
  const before = JSON.stringify(choice);
  try {
    visual.commitRookVisual(true);
    assert.deepEqual(pieces.wornClothing(choice), ["shirt", "pants", "belt", "shoes"], "starter coverage stays coherent");
    assert.equal(visual.rookDorianEnabled(catalog.VILLAGER_ID), false);
    visual.commitRookVisual(false);
    const stock = pieces.wornClothing(rookChoice());
    assert(stock.includes("coat") && stock.includes("gloves") && !stock.includes("shirt"));
    assert.equal(JSON.stringify(choice), before);
  } finally { visual.commitRookVisual(true); }
});

test("starter controls offer only their working dye channel and retire unavailable fallback categories", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const original = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, IS_REACT_ACT_ENVIRONMENT: true })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  let root;
  try {
    const { createRoot } = await import("react-dom/client");
    const { ClothingColorToolbar } = await vite.ssrLoadModule("/src/game/characters/ClothingColorToolbar.tsx");
    const { DressingRoom } = await vite.ssrLoadModule("/src/game/characters/DressingRoom.tsx");
    const choice = rookChoice();
    visual.commitRookVisual(true);
    root = createRoot(document.querySelector("#root"));
    await act(async () => root.render(h(ClothingColorToolbar, { choice, piece: "shirt", onChange() {} })));
    assert.deepEqual([...document.querySelectorAll("[data-color-channel]")].map(item => item.textContent), ["Themes", "Main"]);
    await act(async () => document.querySelector('[data-color-channel="color"]').click());
    assert.equal(document.querySelector('input[type="color"]').value, "#525b63");
    await act(async () => visual.commitRookVisual(false));
    assert(document.querySelector('[data-color-channel="accent"]'), "legacy controls reappear on the accepted fallback");
    await act(async () => visual.commitRookVisual(true));
    const changes = [];
    await act(async () => root.render(h(DressingRoom, { choice, equippedChoice: choice,
      onChange: value => changes.push(value), onTryOn: value => changes.push(value) })));
    await act(async () => document.querySelector('[data-apparel-entry="middle"]').click());
    const tops = document.querySelector('[data-category="tops"]');
    if (tops) await act(async () => tops.click());
    assert.equal(document.querySelector(".dressing-catalog").hidden, false);
    assert(document.body.textContent.includes("Fitted shirt"));
    assert(!document.body.textContent.includes("Load wardrobe pack"));
    await act(async () => visual.commitRookVisual(false));
    assert.equal(document.querySelector(".dressing-catalog").hidden, true);
    assert(document.querySelector("[data-apparel-entry]"));
    assert.match(document.body.textContent, /backup character model/);
    assert.deepEqual(changes, [], "fallback navigation never writes a new outfit");
  } finally {
    if (root) await act(async () => root.unmount());
    visual.commitRookVisual(true);
    dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});

test("stock single colors and Black reach the fitted locks, backing and native Rook hair", async () => {
  const { prepareVillager, applyVillagerLook } = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
  const { appearanceHairPalette } = await vite.ssrLoadModule("/src/game/characters/fittedWardrobe/hairColors.ts");
  const swatches = catalog.CHARACTER_APPEARANCE_OPTIONS.hair_color;
  for (const hair of ["RCut_01", "VCut_01", "RCut_08"]) {
    for (const { id, color } of swatches) {
      const tint = appearanceHairPalette({ hair, hair_color: id });
      assert.equal(tint?.base, id === "original" ? undefined : color, hair + "/" + id);
    }
  }
  assert.equal(appearanceHairPalette({ hair: "Flora_01", hair_color: "copper" }), undefined, "native curve shading stays unchanged");
  const scene = actor(), stock = scene.getObjectByName("hair");
  scene.getObjectByName("face").name = "Rook_Head";
  stock.name = "Rook_Hair_Coat";
  stock.material.name = "Rook_Hair";
  stock.material.map = new Texture();
  const hairSource = new Group();
  hairSource.name = "RCut_01";
  for (const name of ["Chestnut STRAIGHT", "Under strands"]) {
    const hair = stock.clone(false);
    hair.material = stock.material.clone();
    hair.material.name = name;
    hairSource.add(hair);
  }
  for (const source of [undefined, hairSource]) {
    const model = prepareVillager(scene, { female: false, hairSource: source });
    try {
      const layers = source ? model.fittedHair.children : [model.root.getObjectByName("Rook_Hair_Coat")];
      const keys = new Set();
      for (const { material } of layers) {
        keys.add(material.customProgramCacheKey());
        const shader = { ...ShaderLib.standard, uniforms: {} };
        material.onBeforeCompile(shader);
        if (source) {
          assert.match(material.customProgramCacheKey(), /-swept/);
          assert.match(shader.vertexShader, /cutPart = position.xy/);
          assert.match(shader.fragmentShader, /abs\(cutPart.x\)/);
        }
        if (material.name === "Under strands") {
          assert.doesNotMatch(shader.fragmentShader, /pigment \*= \.66/);
          assert.match(shader.fragmentShader, /float detail = 0\./, "the atlas patch cannot override the selected pigment");
        }
        const apply = hair_color => applyVillagerLook(model, catalog.characterLook(rookChoice({ hair: source?.name ?? "natural", hair_color })));
        for (const id of ["soft-black", "copper", "black", "ash", "original"]) {
          apply(id);
          assert.equal(shader.uniforms.cutOriginal.value, Number(id === "original"));
          if (id !== "original") assert.equal(shader.uniforms.cutBase.value.getHexString(), swatches.find(s => s.id === id).color.slice(1));
          assert.equal(material.map, stock.material.map);
        }
      }
      assert.equal(keys.size, layers.length, "the backing has a separate program");
    } finally { model.dispose(); }
  }
  stock.material.map.dispose();
});
