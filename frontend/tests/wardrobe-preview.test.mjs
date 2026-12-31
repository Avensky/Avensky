import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const expectedHairStyles = JSON.parse(readFileSync(new URL("../../packages/wardrobe-catalog/fitted-hair.json", import.meta.url), "utf8"));
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

test("catalog hair styles appear in the preview menu with their GLB mesh names", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { availableHairStyles, installedHairStyles, characterAppearance, fittedHairAsset, ROOK_ID, VILLAGER_ID } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const installed = installedHairStyles(VILLAGER_ID);
    assert.deepEqual(installed.map(({ id, label, url, mesh }) => [id, label, url, mesh]),
      expectedHairStyles.filter(s => (s.characterId ?? VILLAGER_ID) === VILLAGER_ID || s.alsoFits === VILLAGER_ID).map(({ id, label, url, mesh }) => [id, label, url, mesh]));
    assert.deepEqual(availableHairStyles(VILLAGER_ID).map(style => style.id), installed.map(style => style.id));
    const rook = expectedHairStyles.filter(s => s.characterId === ROOK_ID && s.id.startsWith("RCut_"));
    assert.equal(rook.length, 15);
    assert.equal(installed.length, 33);
    assert.deepEqual(availableHairStyles(ROOK_ID).map(style => style.id), ["natural", ...rook.map(s => s.id)]);
    const { creatorChoice } = await server.ssrLoadModule("/src/game/characters/characterStyles.ts");
    const male = creatorChoice("", "male");
    male.appearance.hair = "RCut_01";
    assert.equal(creatorChoice("", "male", male).appearance.hair, "RCut_01");
    const female = creatorChoice("", "female", male);
    assert.equal(female.appearance.hair, "VCut_01");
    assert.equal(creatorChoice("", "male", female).appearance.hair, "RCut_01");
    for (const cut of rook) {
      const draft = { ...male, appearance: { ...male.appearance, hair: cut.id, hair_color: "copper" } };
      const other = creatorChoice("", "female", draft);
      assert.equal(other.appearance.hair, cut.pairedHair ?? "RCut_08");
      assert.equal(other.appearance.hair_color, "copper");
      assert.equal(creatorChoice("", "male", other).appearance.hair, cut.id);
      assert.ok(fittedHairAsset(VILLAGER_ID, other.appearance.hair));
    }
    for (const id of ["Rook_Mia", "Rook_Camille", "Rook_Bridget", "Rook_Yuki"]) {
      const legacy = { ...male, appearance: { ...male.appearance, hair: id, hair_color: "copper" } };
      assert.equal(characterAppearance(legacy).hair, "natural");
      assert.equal(characterAppearance(legacy).hair_color, "copper");
      assert.equal(legacy.appearance.hair, id, "opening a save does not mutate it");
      assert.equal(fittedHairAsset(ROOK_ID, id), undefined);
      const original = expectedHairStyles.find(s => s.id === id).pairedHair;
      assert.equal(creatorChoice("", "male", { ...female, appearance: { ...female.appearance, hair: original } }).appearance.hair, "natural");
    }
    for (const row of expectedHairStyles.filter(s => s.pairedHair)) {
      const other = expectedHairStyles.find(s => s.id === row.pairedHair);
      assert.equal(other?.pairedHair, row.id);
      assert.notEqual(other.characterId ?? VILLAGER_ID, row.characterId ?? VILLAGER_ID);
      assert.notEqual(other.sha256, row.sha256);
    }
    const classic = installed.find(style => style.id === "Village_Braid_01");
    assert.ok(classic, "Classic Braid is a separate fitted selection");
    assert.equal(classic.label, "Classic Braid");
    assert.equal(classic.mesh, "Village_Braid_01");
    assert.equal(availableHairStyles(VILLAGER_ID).some(style => style.id === "natural"), false);
  } finally {
    await server.close();
  }
});

test("Vesper always offers bundled Classic Braid while Rook keeps Natural without installed hair packs", async () => {
  const server = await wardrobePreviewServer({}, null, []);
  try {
    const { availableHairStyles, installedHairStyles, fittedHairAsset, characterLook, VILLAGER_ID, ROOK_ID } =
      await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { creatorChoice } = await server.ssrLoadModule("/src/game/characters/characterStyles.ts");
    assert.deepEqual(installedHairStyles(VILLAGER_ID), []);
    assert.deepEqual(availableHairStyles(VILLAGER_ID).map(style => style.id), ["Village_Braid_01"]);
    assert.equal(fittedHairAsset(VILLAGER_ID, "Village_Braid_01"), undefined);
    assert.deepEqual(availableHairStyles(ROOK_ID).map(style => style.id), ["natural"]);
    const fresh = creatorChoice("street", "female");
    assert.equal(fresh.appearance.hair, "Village_Braid_01");
    assert.equal(characterLook(fresh).requiresBonnet, true);
    assert.equal(creatorChoice("street", "male").appearance.hair, "natural");
    const legacy = { ...fresh, appearance: { ...fresh.appearance, hair: "natural", hair_palette: { base: "#674123" } } };
    const stored = structuredClone(legacy);
    assert.equal(creatorChoice("trailhead", "female", legacy).appearance.hair, "natural", "an existing Vesper save keeps its look");
    assert.equal(characterLook(legacy).requiresBonnet, false, "hiding a tile does not force a saved outfit's headwear");
    assert.deepEqual(legacy, stored);
    const changedRig = creatorChoice("street", "female", creatorChoice("street", "male"));
    assert.equal(changedRig.appearance.hair, "Village_Braid_01", "a new Vesper rig uses a selectable hairstyle");
  } finally {
    await server.close();
  }
});

test("Classic Braid saves separately while original braid-and-bonnet saves retain their IDs and colors", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { characterAppearance, characterLook, VILLAGER_ID } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { applyCreatorWardrobe } = await server.ssrLoadModule("/src/game/characters/characterStyles.ts");
    const { restoreLocalOutfitHair, localOutfitHairLabel } = await server.ssrLoadModule("/src/game/characters/fittedWardrobe/localOutfitHair.ts");
    const palette = { base: "#654231", roots: "#3d2924", highlights: "#a67550", tips: "#825136", highlightStrength: .4, tipBlend: .6 };
    const base = { id: VILLAGER_ID, outfit: "dockwear", garments: { top: "top-03" }, removedClothing: ["bonnet-bow"] };
    for (const hair of ["natural", "Village_Braid_01"]) {
      const saved = { ...base, appearance: { ...characterAppearance(base), hair, hair_palette: palette } };
      const stored = JSON.parse(JSON.stringify(saved));
      const restored = restoreLocalOutfitHair(stored);
      assert.deepEqual(restored, stored, "current saved choices need no migration");
      const look = characterLook(restored);
      assert.equal(look.appearance.hair, hair);
      assert.deepEqual(look.appearance.hair_palette, palette);
      const changedOutfit = applyCreatorWardrobe({ id: VILLAGER_ID, outfit: "race-crew" }, restored);
      assert.equal(changedOutfit.appearance.hair, hair, "a wardrobe change keeps the chosen braid");
      assert.deepEqual(changedOutfit.appearance.hair_palette, palette);
    }
    const localClassic = { ...base, appearance: { ...characterAppearance(base), hair: "natural" }, localHair: {
      id: "Village_Braid_01", original: false, palette, groom: { pieces: {}, volume: .5, thickness: .5 },
    } };
    const imported = restoreLocalOutfitHair(localClassic);
    assert.equal(imported.appearance.hair, "Village_Braid_01");
    assert.deepEqual(imported.appearance.hair_palette, palette);
    assert.equal(imported.appearance.hair_groom, undefined, "the original braid has no editable groom channels");
    assert.deepEqual(imported.garments, base.garments);
    assert.deepEqual(imported.removedClothing, base.removedClothing);
    assert.equal(localOutfitHairLabel(localClassic), "Classic Braid");
    for (const id of ["stock", "hair-01"]) {
      const legacy = { ...localClassic, localHair: { ...localClassic.localHair, id } };
      const restored = restoreLocalOutfitHair(legacy);
      assert.equal(restored.appearance.hair, "natural", "legacy stock selections keep the braid and bonnet");
      assert.equal(restored.appearance.hair_groom, undefined);
      assert.deepEqual(restored.garments, base.garments);
      assert.deepEqual(restored.removedClothing, base.removedClothing);
      assert.equal(localOutfitHairLabel(legacy), "Long braid and bonnet");
    }
  } finally {
    await server.close();
  }
});

test("Classic Braid includes its bonnet without rewriting saved headwear, removal choices or dyes", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { characterLook, DEFAULT_CHARACTER, ROOK_ID } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { clothingColorKey, clothingColors, withClothingColors, wornClothing } = await server.ssrLoadModule("/src/game/characters/clothingPieces.ts");
    const { applyWardrobeItem } = await server.ssrLoadModule("/src/game/characters/applyWardrobeItem.ts");
    const saved = { ...DEFAULT_CHARACTER, garments: { hat: "hat-01", skirt: "skirt-01" },
      removedClothing: ["bonnet-bow", "sleeves"], appearance: { ...DEFAULT_CHARACTER.appearance, hair: "natural",
        item_colors: { "hat-01:hat": { color: "#123456", accent: "#654321" }, "dockwear:hat": { color: "#cc9977" } } } };
    const original = structuredClone(saved);
    const trial = { ...saved, garments: { hat: "hat-02", skirt: "skirt-02" },
      removedClothing: ["hat", "bonnet-bow"], appearance: { ...saved.appearance, hair: "Village_Braid_01" } };
    const equipped = applyWardrobeItem(saved, trial, "hairstyle");
    assert.deepEqual(equipped.garments, saved.garments, "Equip item does not commit the clothing draft");
    assert.deepEqual(equipped.removedClothing, saved.removedClothing);
    assert.deepEqual(equipped.appearance.item_colors, saved.appearance.item_colors);
    for (const choice of [equipped, { ...equipped, removedClothing: ["hat", ...equipped.removedClothing] }]) {
      const stored = JSON.parse(JSON.stringify(choice));
      const storedBeforeLook = structuredClone(stored);
      const look = characterLook(stored);
      assert.equal(look.requiresBonnet, true);
      assert.equal(look.appearance.headwear, "hat");
      assert.equal(look.garments.hat, undefined, "saved alternative headwear does not replace the included bonnet");
      assert.equal(look.garments.skirt, "skirt-01");
      assert(!look.removedClothing.includes("hat"), "saved bonnet removal cannot uncover this hairstyle");
      assert(look.removedClothing.includes("bonnet-bow"), "the optional bonnet bow remains independently removable");
      assert(look.removedClothing.includes("sleeves"));
      assert(wornClothing(stored).includes("hat"));
      assert.deepEqual(stored, storedBeforeLook, "normalizing a loaded save never mutates its stored choices");
    }
    const dyed = withClothingColors(equipped, "hat", { color: "#aa7722", accent: "#ddeecc" });
    assert.equal(clothingColorKey(dyed, "hat"), "village-bonnet:hat");
    assert.deepEqual(clothingColors(characterLook(dyed), "hat"), { color: "#aa7722", accent: "#ddeecc" });
    assert.deepEqual(dyed.appearance.item_colors["hat-01:hat"], saved.appearance.item_colors["hat-01:hat"]);
    assert.deepEqual(dyed.appearance.item_colors["dockwear:hat"], saved.appearance.item_colors["dockwear:hat"]);
    for (const hair of ["natural", "Space_Buns"]) {
      const switched = { ...dyed, appearance: { ...dyed.appearance, hair } };
      const look = characterLook(switched);
      assert.equal(look.requiresBonnet, false);
      assert.equal(look.garments.hat, "hat-01", "another hairstyle restores the saved alternative hat");
      assert.deepEqual(clothingColors(look, "hat"), saved.appearance.item_colors["hat-01:hat"]);
      const removed = characterLook({ ...switched, removedClothing: ["hat", ...switched.removedClothing] });
      assert(removed.removedClothing.includes("hat"), "other hairstyles retain normal headwear removal");
    }
    assert.deepEqual(saved, original, "discarding the hairstyle preview can reuse the untouched equipped choice");
    assert.equal(characterLook(saved).garments.hat, "hat-01");
    assert.equal(characterLook({ ...DEFAULT_CHARACTER, outfit: "medieval-04" }).outfitRemovals.includes("hat"), true);
    const dress = characterLook({ ...DEFAULT_CHARACTER, outfit: "medieval-04", appearance: { hair: "Village_Braid_01" } });
    assert.equal(dress.garments.dress, "medieval-04");
    assert.equal(dress.outfitRemovals.includes("hat"), false, "an outfit default cannot remove the included bonnet");
    assert.equal(dress.removedClothing.includes("hat"), false);
    assert.equal(characterLook({ id: ROOK_ID, outfit: "night-run", appearance: { hair: "Village_Braid_01" } }).requiresBonnet, false);
  } finally {
    await server.close();
  }
});

test("Classic Braid resolves its bundled hair and bonnet without requesting a separate fitted GLB", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { characterLook, DEFAULT_CHARACTER, fittedHairAsset, installedHairStyles } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { resolveWardrobePreview, resolveRetainedWardrobePreview } = await server.ssrLoadModule("/src/game/characters/wardrobePreviewAssets.ts");
    const { getWardrobeGarment } = await server.ssrLoadModule("/src/game/characters/wardrobeGarments.ts");
    const { makeVillageAvailable, makeGarmentAvailable } = await server.ssrLoadModule("virtual:wardrobe-preview");
    const village = makeVillageAvailable("village", "cut");
    const classic = installedHairStyles(DEFAULT_CHARACTER.id).find(style => style.id === "Village_Braid_01");
    assert(classic, "Classic remains a selectable and save-compatible catalog style");
    assert.equal(fittedHairAsset(DEFAULT_CHARACTER.id, classic.id), undefined);
    const oldAsset = makeGarmentAvailable(classic.url, { name: classic.mesh });
    const choice = { ...DEFAULT_CHARACTER, garments: { hat: "hat-01" },
      appearance: { ...DEFAULT_CHARACTER.appearance, hair: classic.id } };
    const look = characterLook(choice);
    for (const kind of ["garage", "portrait"]) {
      const request = { preferredUrl: "village", villageKind: "portrait", kind };
      const previous = resolveWardrobePreview({ ...request, look: characterLook(DEFAULT_CHARACTER), sources: { village } }).preview;
      for (const allowStockHair of [false, true]) {
        for (const hair of [undefined, null, oldAsset]) {
          const sources = { village, [classic.url]: hair, "blob:old-classic-braid": hair };
          const result = resolveWardrobePreview({ ...request, look, sources, previous, allowStockHair,
            hairFileUrl: "blob:old-classic-braid" });
          assert.equal(result.unavailable, false);
          assert.deepEqual(result.pendingUrls, [], "neither the old hair pack nor saved alternative hat delays this look");
          assert.equal(result.optionalHairUrl, undefined, "roster entry must not start an optional hair download either");
          assert.equal(result.preview.look, look, "the bonneted style replaces the prior preview immediately");
          assert.equal(result.preview.hairSource, undefined, "a cached bonnet-free GLB cannot replace the bundled braid");
          assert.deepEqual(result.preview.garments, []);
          const retained = resolveRetainedWardrobePreview(result.preview, sources, previous, "blob:old-classic-braid");
          assert.equal(retained.preview, result.preview);
          assert.deepEqual(retained.pendingUrls, []);
          assert.equal(retained.optionalHairUrl, undefined, "a retained world rig also uses only bundled hair");
          assert.equal(retained.unavailable, false);
        }
      }
      const alternate = characterLook({ ...choice, appearance: { ...choice.appearance, hair: "natural" } });
      const restored = resolveWardrobePreview({ ...request, look: alternate, sources: { village } });
      assert.deepEqual(restored.pendingUrls, [getWardrobeGarment("hat-01").mobileUrl], "switching away restores normal saved-headwear loading");
    }
    assert.equal(fittedHairAsset(DEFAULT_CHARACTER.id, "Space_Buns")?.id, "Space_Buns", "other fitted styles still resolve their own assets");
  } finally {
    await server.close();
  }
});

test("Classic Braid preview and Discard are free, only a confirmed haircut spends AVB and preserves saved headwear", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const originals = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  document.hasFocus = () => true;
  HTMLElement.prototype.scrollIntoView = () => {};
  let server, root, client;
  try {
    server = await wardrobePreviewServer();
    const { CharacterPage } = await server.ssrLoadModule("/src/game/characters/CharacterPage.tsx");
    const { characterLook, DEFAULT_CHARACTER } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { useUIStore: ui } = await server.ssrLoadModule("/src/store/menus/uiStore.ts");
    const { useSocialStore: social, selectEquippedCharacter } = await server.ssrLoadModule("/src/store/social/socialStore.ts");
    client = await server.ssrLoadModule("/src/net/socialClient.ts");
    const requests = [], previews = [];
    client.setSocialConnection({ readyState: WebSocket.OPEN, send: value => requests.push(JSON.parse(value)) });
    const saved = { ...DEFAULT_CHARACTER, garments: { hat: "hat-01", skirt: "skirt-01" },
      removedClothing: ["hat", "bonnet-bow"], appearance: { ...DEFAULT_CHARACTER.appearance, hair: "natural",
        item_colors: { "hat-01:hat": { color: "#123456" }, "village-bonnet:hat": { color: "#aa7722" } } } };
    social.setState({ view: { profile: { id: "bonnet-owner", active_character_id: "bonnet-slot", name: "Ava",
      characters: [{ id: "bonnet-slot", name: "Ava", appearance: saved }],
      progression: { character: saved, cosmetics_revision: 1, cash: 35, credits: 400 },
    } } });
    ui.getState().setScreen("heroes", "wardrobe");
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(createElement(CharacterPage, { tab: "body", onReady: () => {},
      beforeClose: { current: null }, onPreview: choice => previews.push(choice) })));
    const click = selector => act(async () => {
      const button = document.querySelector(selector);
      assert(button && !button.closest("[hidden]") && !button.disabled, selector);
      button.click();
    });
    const checkHeadwearSave = choice => {
      assert.deepEqual(choice.garments, saved.garments);
      assert.deepEqual(choice.removedClothing, saved.removedClothing);
      assert.deepEqual(choice.appearance.item_colors, saved.appearance.item_colors);
    };
    const acknowledge = async (request, revision) => act(async () => client.receiveSocialResult({ request_id: request.request_id,
      ok: true, data: { character: request.character, cosmetics_revision: revision, cash: (3 - revision) * 50 } }));
    await click('[data-body-section="hairstyle"]');
    assert.equal(document.querySelector('[data-creator-option="natural"]'), null, "Natural is absent from Vesper's Wardrobe picker");
    assert.equal(previews.at(-1).appearance.hair, "natural", "opening the gallery keeps a legacy saved cut");
    assert.equal(document.activeElement.dataset.creatorOption, "Village_Braid_01");
    assert.equal(requests.length, 0, "focus alone cannot equip Classic Braid");
    await click('[data-body-back]');
    assert.deepEqual(selectEquippedCharacter(social.getState()), saved);
    await click('[data-body-section="hairstyle"]');
    await click('[data-creator-option="Village_Braid_01"]');
    assert.equal(previews.at(-1).appearance.hair, "Village_Braid_01");
    assert.equal(characterLook(previews.at(-1)).requiresBonnet, true);
    assert.equal(characterLook(previews.at(-1)).removedClothing.includes("hat"), false);
    checkHeadwearSave(previews.at(-1));
    assert.equal(requests.length, 0, "previewing the included bonnet does not save anything");
    const buy = () => document.querySelector("[data-equip-item]");
    const balance = () => social.getState().view.profile.progression.cash;
    assert.equal(buy().textContent, "Haircut · 50 AVB");
    assert.equal(buy().disabled, true);
    assert.match(document.querySelector(".wardrobe-item-actions [role=status]").textContent, /Need 15 AVB more/);
    await click('[data-discard-item-preview]');
    assert.equal(previews.at(-1).appearance.hair, "natural");
    assert.equal(characterLook(previews.at(-1)).removedClothing.includes("hat"), true);
    checkHeadwearSave(previews.at(-1));
    assert.deepEqual(selectEquippedCharacter(social.getState()), saved);
    assert.equal(balance(), 35);
    const { view } = social.getState();
    await act(async () => social.setState({ view: { ...view, profile: { ...view.profile,
      progression: { ...view.profile.progression, cash: 100 } } } }));
    await click('[data-creator-option="Village_Braid_01"]');
    await click('[data-equip-item]');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].action, "character_haircut");
    assert.equal(requests[0].character_slot_id, "bonnet-slot");
    assert.equal(requests[0].haircut_revision, 1);
    assert.equal(requests[0].haircut_fee, 50);
    assert.equal(buy().disabled, true, "a second purchase cannot be submitted");
    assert.equal(balance(), 100, "the client never spends optimistically");
    assert.equal(requests[0].character.appearance.hair, "Village_Braid_01");
    checkHeadwearSave(requests[0].character);
    await acknowledge(requests[0], 2);
    assert.equal(balance(), 50);
    assert.equal(social.getState().view.profile.progression.credits, 400);
    assert.equal(social.getState().cachedCosmetics.cash, undefined);
    assert.equal(characterLook(selectEquippedCharacter(social.getState())).requiresBonnet, true);
    await click('[data-creator-option="Village_Braid_01"]');
    assert.equal(buy().disabled, true, "no new cut to buy");
    assert.doesNotMatch(buy().textContent, /AVB/);
    await click('[data-discard-item-preview]');
    await click('[data-creator-option="Space_Buns"]');
    assert.equal(characterLook(previews.at(-1)).requiresBonnet, false);
    assert.equal(characterLook(previews.at(-1)).removedClothing.includes("hat"), true);
    await click('[data-discard-item-preview]');
    assert.equal(previews.at(-1).appearance.hair, "Village_Braid_01", "Discard returns to the equipped bonneted style");
    assert.equal(requests.length, 1);
    await click('[data-creator-option="Space_Buns"]');
    await click('[data-equip-item]');
    assert.equal(requests.length, 2);
    checkHeadwearSave(requests[1].character);
    assert.equal(requests[1].haircut_revision, 2);
    await act(async () => client.receiveSocialResult({ request_id: requests[1].request_id, ok: false, message: "Try again" }));
    assert.equal(balance(), 50);
    assert.equal(selectEquippedCharacter(social.getState()).appearance.hair, "Village_Braid_01");
    assert.equal(document.querySelector('[aria-label="Recover unsaved changes"]'), null, "failed charges never enter autosave");
    await click('[data-equip-item]');
    assert.equal(requests.length, 3);
    await acknowledge(requests[2], 3);
    assert.equal(balance(), 0);
    const restored = selectEquippedCharacter(social.getState());
    assert.equal(restored.appearance.hair, "Space_Buns");
    assert.equal(characterLook(restored).requiresBonnet, false);
    assert.equal(characterLook(restored).removedClothing.includes("hat"), true);
  } finally {
    if (root) await act(async () => root.unmount());
    client?.setSocialConnection(null);
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});

test("saved Vesper tennis outfits resolve both Space Buns IDs to the installed fit", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { characterLook, installedHairStyles, VILLAGER_ID } = await server.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { restoreLocalOutfitHair, localOutfitHairLabel } = await server.ssrLoadModule("/src/game/characters/fittedWardrobe/localOutfitHair.ts");
    const garments = { dress: "local-tennis-dress", shoes: "local-wave-wedges" };
    const outfit = { id: VILLAGER_ID, outfit: "dockwear", garments, appearance: { hair: "Space_Buns" } };
    const installed = installedHairStyles(VILLAGER_ID).find(style => style.id === "Space_Buns");
    assert.ok(installed);
    assert.equal(characterLook(restoreLocalOutfitHair(outfit)).appearance.hair, installed.id);
    assert.deepEqual(restoreLocalOutfitHair(outfit).garments, garments);

    for (const id of ["Space_Buns", "Space_Buns_Original_Cards"]) {
      const saved = { ...outfit, appearance: { hair: "natural" }, localHair: {
        id, original: false, palette: { base: "#8e362a" },
      } };
      const restored = restoreLocalOutfitHair(saved);
      assert.equal(characterLook(restored).appearance.hair, installed.id);
      assert.equal(restored.appearance.hair_palette.base, "#8e362a");
      assert.deepEqual(restored.garments, garments);
      assert.equal(localOutfitHairLabel(saved), installed.label);
    }
  } finally {
    await server.close();
  }
});

test("emote tab keeps the stable fitting stage unless a garage interaction needs a car", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { characterEmoteNeedsGarage } = await server.ssrLoadModule("/src/game/characters/characterPreviewStage.ts");
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", undefined, false), false);
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", "makeup-check", false), false);
    assert.equal(characterEmoteNeedsGarage("details", "Whole car", undefined, false), false);
    assert.equal(characterEmoteNeedsGarage("emotes", "Whole car", undefined, false), true);
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", "pose-lean", false), true);
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", "interact-driver-door", false), true);
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", "mirror-makeup", false), true);
    assert.equal(characterEmoteNeedsGarage("emotes", "Full body", undefined, true), true);
  } finally {
    await server.close();
  }
});

test("fitting camera stays on the safe stage-facing side during character rotation", async () => {
  const server = await wardrobePreviewServer();
  try {
    const { orientFittingCameraOffset } = await server.ssrLoadModule("/src/game/characters/clothingFraming.ts");
    const { Quaternion, Vector3 } = await import("three");
    const axis = new Vector3(0, 1, 0);
    const atRest = orientFittingCameraOffset(new Vector3(0, .25, 2), new Quaternion(), true);
    for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 1.8]) {
      const actorRotation = new Quaternion().setFromAxisAngle(axis, yaw);
      const camera = orientFittingCameraOffset(new Vector3(0, .25, 2), actorRotation, true);
      assert.ok(camera.distanceTo(atRest) < 1e-6, "turning the model cannot turn the camera");
    }
    const moving = orientFittingCameraOffset(new Vector3(0, .25, 2),
      new Quaternion().setFromAxisAngle(axis, Math.PI), false);
    assert.ok(moving.distanceTo(atRest) > 1, "vehicle/cockpit cameras keep their normal pose");
  } finally {
    await server.close();
  }
});

function wardrobePreviewServer(modelFallbacks = {}, assetRelease = null, hairIds = expectedHairStyles.map(({ id }) => id)) {
  return createServer({
    // Each case loads its modules through SSR. Different installed-hair defines
    // must not start a background scan of the entire game for every fixture.
    optimizeDeps: { noDiscovery: true },
    define: {
      __FITTED_HAIR_IDS__: JSON.stringify(hairIds),
      __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["skirt-01", "skirt-02", "skirt-03", "skirt-04", "gothic-skirt-02", "gothic-skirt-03", "gothic-skirt-04", "bowtie-01", "medieval-04"]),
      __DRESSING_ROOM_MOBILE_IDS__: JSON.stringify(["hat-01", "medieval-04"]),
      __DRESSING_ROOM_REVISION_IDS__: JSON.stringify(["gothic-skirt-02", "gothic-skirt-03"]),
      __STANDALONE_CORSET_LODS__: JSON.stringify({
        "gothic-05": { garage: true, mobile: false },
        "gothic-laced-bodice": { garage: true, mobile: true },
      }),
      __BUNDLED_WARDROBE_LODS__: JSON.stringify({
        "gothic-05": { garage: true, mobile: false },
        "gothic-01": { garage: true, mobile: true },
      }),
      __VILLAGER_MODEL_URL__: JSON.stringify("village-full"),
      __VILLAGER_PORTRAIT_URL__: JSON.stringify("village"),
      __CHARACTER_MODEL_FALLBACKS__: JSON.stringify(modelFallbacks),
      __STAGING_ASSET_RELEASE__: JSON.stringify(assetRelease),
    },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
    plugins: [{
      name: "wardrobe-preview-test",
      enforce: "pre",
      transform(source, id) {
        if (/\/(?:DressContactMotion|WedgeSandalMotion|HairstylePreviewTurn|useHairstylePreviewTurn)\.tsx?$/.test(id)) {
          return source.replace('from "@react-three/fiber"', 'from "virtual:wardrobe-preview"');
        }
        if (id.endsWith("/GarageDriver.tsx")) return source
          .replace(/from "(?:@react-three\/fiber|\.\/(?:CharacterTurntable|CharacterLoadingEffect|GarageEmotePlayer|villagerModel)|\.\.\/preview\/PreviewLoadingSeal|\.\.\/\.\.\/assets\/useAssetGLTF)"/g, 'from "virtual:wardrobe-preview"')
          .replace('import { useFrame, useThree }', 'import { useFrame, useThree, SceneGroup }')
          .replaceAll("<group ", "<SceneGroup ").replaceAll("</group>", "</SceneGroup>");
      },
      resolveId(id) { if (id === "virtual:wardrobe-preview") return "\0wardrobe-preview-test"; },
      load(id) {
        if (id !== "\0wardrobe-preview-test") return;
        return `
          import { createElement, useImperativeHandle, useLayoutEffect, useState } from "react";
          import { Bone, BufferGeometry, Float32BufferAttribute, Group, Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";

          export function SceneGroup({ref, children}) {
            const [group] = useState(() => new Group());
            useImperativeHandle(ref, () => group, [group]);
            return createElement("div", null, children);
          }
          const assets = new Map(), invalidate = () => {};
          export const prepared = [], committed = [], appliedLooks = [], loadedGarments = [], loadedBodies = [];
          export const assetReads = [];
          export const useThree = selector => selector({ size: { width: 1200 }, invalidate });
          const frames = new Map();
          export function useFrame(callback, priority = 0) {
            useLayoutEffect(() => {
              frames.set(callback, priority);
              return () => { frames.delete(callback); };
            }, [callback, priority]);
          }
          export function tick(delta) {
            for (const [callback] of [...frames].sort((a, b) => a[1] - b[1])) callback({ invalidate }, delta);
          }
          export const CharacterTurntable = ({ children }) => children;
          export const CharacterLoadingEffect = () => createElement("span", { "data-victory-loading": true });
          export const PreviewLoadingStatus = ({ label }) => createElement("span", { role: "status" }, label);
          export const villagerModelUrl = (look, kind, villageKind = kind) => look.wardrobe?.set ?? (villageKind === "portrait" ? "village" : "village-full");
          export const applyVillagerLook = (model, look) => { appliedLooks.push(look); };

          function fixtureMesh(name, shape = "full") {
            if (shape === "group") {
              const group = new Group();
              group.name = name;
              return group;
            }
            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
            if (shape !== "no-skin") {
              geometry.setAttribute("skinIndex", new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 4));
              geometry.setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
            }
            if (shape !== "non-indexed") geometry.setIndex([0, 1, 2]);
            const hip = new Bone(), spine = new Bone();
            hip.name = "hip";
            spine.name = "spine";
            hip.add(spine);
            const body = new SkinnedMesh(geometry);
            body.name = name;
            body.add(hip);
            body.bind(new Skeleton(shape === "reordered" ? [spine, hip] : [hip, spine]));
            return body;
          }
          export function makeAssetAvailable(url, bodyShape = "full") {
            const scene = new Group();
            scene.name = url;
            if (bodyShape) scene.add(fixtureMesh(bodyShape === "cut" ? "BODY_OUTFIT_CUT" : "BODY_WARDROBE", bodyShape));
            assets.set(url, { scene });
            return scene;
          }
          export function makeVillageAvailable(url, bodyShape = "full") {
            const scene = makeAssetAvailable(url, bodyShape);
            scene.add(fixtureMesh("CLOTH_BOTTOM_SKIRT"));
            return scene;
          }
          export function makeGarmentAvailable(url, { name = "CLOTH_GARMENT", shape, lining = false, excluded = false } = {}) {
            const scene = makeAssetAvailable(url, false);
            const mesh = fixtureMesh(name, shape);
            if (lining) mesh.userData.wardrobeRole = "shorts";
            if (excluded) mesh.material.userData.runtimeExclude = true;
            scene.add(mesh);
            return scene;
          }
          export function makeCorsetAvailable(url, { authored = false, donor = false, tuckedShape } = {}) {
            const scene = makeAssetAvailable(url, donor);
            for (const waist of ["over", "tucked"]) {
              const part = fixtureMesh("CLOTH_CORSET_" + waist.toUpperCase(), waist === "tucked" ? tuckedShape : undefined);
              part.userData = { authoredFit: authored, wardrobeRole: "corset-" + waist };
              scene.add(part);
            }
            return scene;
          }
          export function delayAsset(url, create = () => makeAssetAvailable(url)) {
            let resolve;
            const promise = new Promise(ready => { resolve = ready; });
            assets.set(url, { promise });
            return (fail = false) => {
              if (fail) assets.set(url, { error: new Error("Unavailable " + url) });
              else create();
              resolve();
            };
          }
          export function useAssetGLTF(url) {
            assetReads.push(url);
            const asset = assets.get(url);
            if (!asset) throw new Error("Unexpected " + url);
            if (asset.error) throw asset.error;
            if (asset.promise) throw asset.promise;
            return asset;
          }
          export function prepareVillager(scene, { garments, garmentBody, corsetSource }) {
            const root = new Group();
            const head = new Bone();
            head.name = "head";
            root.add(head);
            root.userData.outfit = [scene.name, ...garments.map(({ item }) => item.id)].join(" ");
            loadedGarments.push(garments.map(garment => [garment.scene.name, garment.authoredFit]));
            loadedBodies.push([garmentBody?.parent?.name, corsetSource?.scene.name]);
            prepared.push(root.userData.outfit);
            return { root, dispose() {} };
          }
          export let mountedRoot;
          export function GarageEmotePlayer({ root }) {
            useLayoutEffect(() => { mountedRoot = root; }, [root]);
            useLayoutEffect(() => { committed.push(root.userData.outfit); }, [root]);
            return createElement("span", { "data-outfit": root.userData.outfit, "data-model": root.uuid });
          }
        `;
      },
    }],
  });
}

test("the wardrobe resolver requests donors and authored tiers in order", async () => {
  const vite = await wardrobePreviewServer({ village: "village-raw" });
  try {
    const { resolveWardrobePreview } = await vite.ssrLoadModule("/src/game/characters/wardrobePreviewAssets.ts");
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { getWardrobeGarment } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarments.ts");
    const { WARDROBE_BODY_DONOR_URLS: [FITTING_BODY_URL] } = await vite.ssrLoadModule("/src/game/characters/wardrobeBody.ts");
    const { makeAssetAvailable, makeVillageAvailable, makeGarmentAvailable, makeCorsetAvailable } =
      await vite.ssrLoadModule("virtual:wardrobe-preview");
    const village = makeVillageAvailable("village", "cut");
    const defaultRequest = { preferredUrl: "village", villageKind: "portrait", kind: "garage" };
    const previous = resolveWardrobePreview({
      ...defaultRequest, look: characterLook(DEFAULT_CHARACTER), sources: { village },
    }).preview;
    assert(previous);

    const hairUrl = "/models/characters/female/wardrobe/alpha/space-buns.glb";
    const hairLook = characterLook({ ...DEFAULT_CHARACTER, appearance: { ...previous.look.appearance, hair: "Space_Buns" } });
    const hairPreview = sources => resolveWardrobePreview({ ...defaultRequest, look: hairLook, sources: { village, ...sources }, previous });
    assert.deepEqual(hairPreview({}).pendingUrls, [hairUrl]);
    const compatibleHair = makeGarmentAvailable(hairUrl, { name: "Space_Buns" });
    assert.equal(hairPreview({ [hairUrl]: compatibleHair }).preview.hairSource, compatibleHair.getObjectByName("Space_Buns"));
    const reordered = makeGarmentAvailable(hairUrl, { name: "Space_Buns", shape: "reordered" });
    assert.equal(hairPreview({ [hairUrl]: reordered }).preview.hairSource, reordered.getObjectByName("Space_Buns"));
    const incompatible = makeGarmentAvailable(hairUrl, { name: "Space_Buns" });
    incompatible.getObjectByName("Space_Buns").skeleton.bones[0].name = "different-rig";
    for (const missing of [null, incompatible]) {
      const fallback = hairPreview({ [hairUrl]: missing });
      assert.equal(fallback.unavailable, true);
      assert.equal(fallback.preview.scene, village);
      assert.equal(fallback.preview.hairSource, undefined);
    }

    // An already visible cut stays in place while the roster loads its replacement.
    // On entry or after a failed download the stock actor can still appear.
    const draftLook = characterLook({ ...DEFAULT_CHARACTER, appearance: {
      ...hairLook.appearance, skin: "deep", hair_color: "copper", makeup: "berry"
    } });
    const rosterHair = (sources, shown = previous) => resolveWardrobePreview({ ...defaultRequest, allowStockHair: true,
      look: draftLook, sources: { village, ...sources }, previous: shown });
    const pendingHair = rosterHair({});
    assert.deepEqual(pendingHair.pendingUrls, []);
    assert.equal(pendingHair.optionalHairUrl, hairUrl);
    assert.equal(pendingHair.preview, previous);
    assert.equal(rosterHair({ [hairUrl]: null }).optionalHairUrl, hairUrl);
    const firstEntry = resolveWardrobePreview({ ...defaultRequest, allowStockHair: true,
      look: draftLook, sources: { village } });
    for (const result of [firstEntry, rosterHair({ [hairUrl]: null }), rosterHair({ [hairUrl]: incompatible })]) {
      assert.equal(result.unavailable, false);
      assert.equal(result.preview.look, draftLook);
      assert.equal(result.preview.scene, village);
      assert.equal(result.preview.hairSource, undefined);
    }
    assert.equal(rosterHair({ [hairUrl]: compatibleHair }).preview.hairSource, compatibleHair.getObjectByName("Space_Buns"));

    const stockSkirt = characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: "village-skirt" } });
    const originalPortrait = makeVillageAvailable("village-raw");
    for (const kind of ["garage", "portrait"]) {
      const next = sources => resolveWardrobePreview({ ...defaultRequest, kind, look: stockSkirt, sources });
      assert.deepEqual(next({}).pendingUrls, ["village"]);
      assert.deepEqual(next({ village: originalPortrait }).pendingUrls, [], "a working packed portrait never requests the original");
      assert.deepEqual(next({ village: null }).pendingUrls, ["village-raw"]);
      const loaded = next({ village: null, "village-raw": originalPortrait });
      assert.deepEqual(loaded.pendingUrls, []);
      assert.equal(loaded.preview.scene, originalPortrait);
      assert.equal(loaded.preview.garments[0].scene, originalPortrait, "the actor and stock skirt reuse the original portrait");
      const exhausted = next({ village: null, "village-raw": null });
      assert.deepEqual(exhausted.pendingUrls, kind === "garage" ? ["village-full"] : []);
      if (kind === "portrait") assert.equal(exhausted.unavailable, true);
    }

    const hat = getWardrobeGarment("hat-01");
    const hatLook = characterLook({ ...DEFAULT_CHARACTER, garments: { hat: hat.id } });
    const mobileHat = makeGarmentAvailable(hat.mobileUrl);
    for (const kind of ["garage", "portrait"]) {
      const request = { ...defaultRequest, kind, look: hatLook, previous };
      assert.deepEqual(resolveWardrobePreview({ ...request, sources: { village } }).pendingUrls, [hat.mobileUrl]);
      const resolved = resolveWardrobePreview({ ...request, sources: { village, [hat.mobileUrl]: mobileHat } });
      assert.deepEqual(resolved.pendingUrls, []);
      assert.equal(resolved.preview.garments[0].scene, mobileHat);
    }

    const skirt = getWardrobeGarment("skirt-01");
    const look = characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: skirt.id } });
    const legacyUrl = "/models/characters/wardrobe/gothic-02.mobile.glb";
    const legacy = makeAssetAvailable(legacyUrl);
    const skirtSources = { village, [skirt.url]: makeGarmentAvailable(skirt.url) };
    const resolveSkirt = sources => resolveWardrobePreview({ ...defaultRequest, look, sources, previous });
    assert.deepEqual(resolveSkirt(skirtSources).pendingUrls, [FITTING_BODY_URL]);
    const baseWithGroup = makeVillageAvailable("village-with-group", "cut");
    baseWithGroup.add(makeAssetAvailable("body-group", "group").getObjectByName("BODY_WARDROBE"));
    assert.deepEqual(resolveSkirt({ ...skirtSources, village: baseWithGroup }).pendingUrls, [FITTING_BODY_URL],
      "a named group on the actor does not override the cut body rig");
    const noActorRig = resolveSkirt({ ...skirtSources, village: makeAssetAvailable("no-actor-rig", "group") });
    assert.deepEqual(noActorRig.pendingUrls, [], "an actor without a body rig cannot use a donor");
    assert.equal(noActorRig.unavailable, true);
    assert.equal(noActorRig.preview, previous);
    for (const [label, rejectedDonor] of [
      ["failed load", null],
      ...[false, "group", "non-indexed", "no-skin", "reordered"].map(shape =>
        [shape || "missing body", makeAssetAvailable(FITTING_BODY_URL, shape)]),
    ]) {
      const sources = { ...skirtSources, [FITTING_BODY_URL]: rejectedDonor };
      const loading = resolveSkirt(sources);
      assert.deepEqual(loading.pendingUrls, [legacyUrl], label + " requests the legacy donor");
      assert.equal(loading.preview, previous);
      const resolved = resolveSkirt({ ...sources, [legacyUrl]: legacy });
      assert.equal(resolved.preview.garmentBody, legacy.getObjectByName("BODY_WARDROBE"));
      assert.deepEqual(resolved.preview.garments.map(({ item }) => item.id), [skirt.id]);
      const failed = resolveSkirt({ ...sources, [legacyUrl]: null });
      assert.deepEqual(failed.pendingUrls, []);
      assert.equal(failed.unavailable, true);
      assert.equal(failed.preview, previous);
      const fresh = resolveWardrobePreview({ ...defaultRequest, look, sources: { ...sources, [legacyUrl]: null } });
      assert.deepEqual(fresh.preview.garments, [], "missing donors leave the stock clothing on a fresh preview");
    }
    const stockWithDonor = { ...skirtSources, [FITTING_BODY_URL]: legacy };
    for (const [label, garment] of [
      ["incompatible rig", makeGarmentAvailable(skirt.url, { shape: "reordered" })],
      ["excluded material", makeGarmentAvailable(skirt.url, { excluded: true })],
      ["no skinned mesh", makeAssetAvailable(skirt.url, false)],
    ]) {
      const sources = { ...skirtSources, [skirt.url]: garment };
      const rejected = resolveSkirt(sources);
      assert.deepEqual(rejected.pendingUrls, [], label + " does not request a donor");
      assert.equal(rejected.unavailable, true, label);
      assert.equal(rejected.preview, previous, label);
      assert.deepEqual(resolveWardrobePreview({ ...defaultRequest, look, sources }).preview.garments, [], label);
    }
    const mixedGarment = makeGarmentAvailable(skirt.url, { shape: "reordered" });
    mixedGarment.add(makeGarmentAvailable("compatible-panel").getObjectByName("CLOTH_GARMENT"));
    const mixedFit = resolveSkirt({ ...stockWithDonor, [skirt.url]: mixedGarment });
    assert.equal(mixedFit.unavailable, false, "one compatible garment panel is enough to render the selection");
    assert.equal(mixedFit.preview.garments[0].scene, mixedGarment);

    const lining = getWardrobeGarment("gothic-skirt-04");
    const liningOnly = resolveWardrobePreview({
      ...defaultRequest, previous, look: characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: lining.id } }),
      sources: { ...stockWithDonor, [lining.url]: makeGarmentAvailable(lining.url, { lining: true }) },
    });
    assert.equal(liningOnly.unavailable, true, "lining that the fitter ignores does not make a skirt ready");
    assert.equal(liningOnly.preview, previous);
    const revised = getWardrobeGarment("gothic-skirt-02");
    const wrongPiece = resolveWardrobePreview({
      ...defaultRequest, previous, look: characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: revised.id } }),
      sources: { ...stockWithDonor, [revised.revisionUrl]: makeGarmentAvailable(revised.revisionUrl, { name: "CLOTH_CORSET_OVER" }) },
    });
    assert.deepEqual(wrongPiece.pendingUrls, [revised.url], "a revision containing a corset falls back to the original skirt");
    assert.equal(wrongPiece.preview, previous);
    const correctRevision = resolveWardrobePreview({
      ...defaultRequest, previous, look: characterLook({ ...DEFAULT_CHARACTER, garments: { skirt: revised.id } }),
      sources: { ...stockWithDonor, [revised.revisionUrl]: makeGarmentAvailable(revised.revisionUrl, { name: "CLOTH_GOTHIC_SKIRT_02" }) },
    });
    assert.equal(correctRevision.preview.garments[0].authoredFit, true, "a compatible revision remains preferred");
    assert.deepEqual(correctRevision.pendingUrls, []);

    const trial = characterLook({
      ...DEFAULT_CHARACTER, wardrobeTrial: { set: "gothic-01", shirt: "none", waist: "tucked" },
    });
    const authored = tier => `/models/characters/female/wardrobe/corsets/gothic-laced-bodice.${tier}.glb`;
    for (const [kind, tier, otherTier] of [["garage", "garage", "mobile"], ["portrait", "mobile", "garage"]]) {
      const preferred = authored(tier), alternate = authored(otherTier);
      const bundleUrl = `/models/characters/wardrobe/gothic-01.${tier}.glb`;
      const request = { ...defaultRequest, kind, look: trial, previous };
      const resolve = sources => resolveWardrobePreview({ ...request, sources });
      assert.deepEqual(resolve({ village, [FITTING_BODY_URL]: legacy }).pendingUrls, [preferred]);
      const sources = { village, [preferred]: makeCorsetAvailable(preferred, { authored: true, tuckedShape: "reordered" }),
        [FITTING_BODY_URL]: legacy };
      const awaitingAlternate = resolve(sources);
      assert.deepEqual(awaitingAlternate.pendingUrls, [alternate], "the authored fit marker does not bypass rig validation");
      assert.equal(awaitingAlternate.preview, previous);
      const alternateScene = makeCorsetAvailable(alternate, { authored: true });
      assert.equal(resolve({ ...sources, [alternate]: alternateScene }).preview.corsetScene, alternateScene);
      const awaitingBundle = resolve({ village, [preferred]: null, [alternate]: null });
      assert.deepEqual(awaitingBundle.pendingUrls, [bundleUrl], "a pending bundle can supply the donor");
      assert.equal(awaitingBundle.preview, previous);
      const bundle = makeCorsetAvailable(bundleUrl, { donor: "full" });
      const bundled = resolve({ village, [preferred]: null, [alternate]: null, [bundleUrl]: bundle });
      assert.equal(bundled.preview.garmentBody, bundle.getObjectByName("BODY_WARDROBE"));
      assert.equal(bundled.preview.corsetScene, bundle);
      assert.deepEqual(bundled.pendingUrls, []);

      const incompatibleBundle = makeCorsetAvailable(bundleUrl, { donor: "reordered" });
      const incompatibleSources = { village, [preferred]: null, [alternate]: null, [bundleUrl]: incompatibleBundle };
      const waitingForDonor = resolve(incompatibleSources);
      assert.deepEqual(waitingForDonor.pendingUrls, [FITTING_BODY_URL], "a bundled body with different bone order requires a separate donor");
      assert.equal(waitingForDonor.preview, previous);
      const recovered = resolve({ ...incompatibleSources, [FITTING_BODY_URL]: legacy });
      assert.equal(recovered.preview.garmentBody, legacy.getObjectByName("BODY_WARDROBE"));
      assert.deepEqual(recovered.pendingUrls, []);
    }
  } finally {
    await vite.close();
  }
});

test("staging opens a dress with the shipped body donor on desktop and mobile", async () => {
  const desktopDress = "/models/characters/female/wardrobe/dress/medieval-04.garage.glb";
  const mobileDress = "/models/characters/female/wardrobe/dress/medieval-04.mobile.glb";
  const donorUrl = "/models/characters/wardrobe/gothic-02.mobile.glb";
  const vite = await wardrobePreviewServer({}, { id: "wardrobe-release",
    paths: { [desktopDress]: true, [mobileDress]: true, [donorUrl]: true } });
  try {
    const { resolveWardrobePreview } = await vite.ssrLoadModule("/src/game/characters/wardrobePreviewAssets.ts");
    const { characterLook, DEFAULT_CHARACTER } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { makeAssetAvailable, makeVillageAvailable, makeGarmentAvailable } = await vite.ssrLoadModule("virtual:wardrobe-preview");
    const village = makeVillageAvailable("village", "cut");
    for (const [kind, dressUrl] of [["garage", desktopDress], ["portrait", mobileDress]]) {
      const frame = { preferredUrl: "village", villageKind: "portrait", kind };
      const previous = resolveWardrobePreview({ ...frame, look: characterLook(DEFAULT_CHARACTER), sources: { village } }).preview;
      const select = sources => resolveWardrobePreview({
        ...frame, look: characterLook({ ...DEFAULT_CHARACTER, outfit: "medieval-04" }), previous, sources,
      });
      const loading = select({ village });
      assert.deepEqual(loading.pendingUrls, [dressUrl, donorUrl], "request the dress and shipped donor together");
      assert.equal(loading.preview, previous, "keep the last rendered outfit while the new dress loads");
      const dress = makeGarmentAvailable(dressUrl), donor = makeAssetAvailable(donorUrl);
      const loaded = select({ village, [dressUrl]: dress, [donorUrl]: donor });
      assert.deepEqual(loaded.pendingUrls, []);
      assert.equal(loaded.unavailable, false);
      assert.equal(loaded.preview.garments[0].scene, dress);
      assert.equal(loaded.preview.garmentBody, donor.getObjectByName("BODY_WARDROBE"));
    }
  } finally {
    await vite.close();
  }
});

test("hairstyle swaps cycle head gestures and skip superseded previews", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
  const globals = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  const renderer = createRoot(document.getElementById("root"));
  let vite;
  try {
    vite = await wardrobePreviewServer();
    const { GarageDriver } = await vite.ssrLoadModule("/src/game/characters/GarageDriver.tsx");
    const { DEFAULT_CHARACTER, installedHairStyles } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { useCharacterPreviewStore: view } = await vite.ssrLoadModule("/src/game/characters/characterPreviewStore.ts");
    const { usePreferencesStore: preferences } = await vite.ssrLoadModule("/src/store/preferences/preferencesStore.ts");
    const fixture = await vite.ssrLoadModule("virtual:wardrobe-preview");
    const hair = installedHairStyles(DEFAULT_CHARACTER.id);
    for (const style of hair.filter(style => ["Hazel_01", "Space_Buns"].includes(style.id))) {
      fixture.makeGarmentAvailable(style.url, { name: style.mesh });
    }
    const latest = hair.find(style => style.id === "Mia_01");
    const finishLoad = fixture.delayAsset(latest.url, () => fixture.makeGarmentAvailable(latest.url, { name: latest.mesh }));
    fixture.makeVillageAvailable("village");
    view.setState({ camera: "Hair", playbackPaused: false, emote: null, insideCar: false });
    preferences.setState({ reducedMotion: false });
    const choose = id => act(async () => renderer.render(createElement(GarageDriver, {
      choice: { ...DEFAULT_CHARACTER, appearance: { ...DEFAULT_CHARACTER.appearance, hair: id } },
      previewPacks: true, upright: true,
    })));
    const step = (frames, delta = 1 / 60) => act(async () => {
      for (let frame = 0; frame < frames; frame++) fixture.tick(delta);
    });
    const cut = () => fixture.appliedLooks.at(-1)?.appearance.hair;
    const head = () => fixture.mountedRoot.getObjectByName("head");
    const atRest = () => {
      const { x, y, z } = head().quaternion;
      return Math.hypot(x, y, z) < .000001;
    };

    await choose("natural");
    assert(atRest());
    await choose("Hazel_01");
    await step(1, 3); // First frame after sleeping in demand mode.
    assert.equal(cut(), "natural");
    assert(head().quaternion.y > .01, "the outgoing cut starts with a side glance");

    await choose("Mia_01");
    await step(30);
    assert.equal(cut(), "natural", "an older ready cut cannot replace the visible hair while the latest one loads");
    assert(atRest(), "the abandoned gesture returns to rest");

    await act(async () => finishLoad());
    await step(6);
    assert.equal(cut(), "natural");
    await step(4);
    assert.equal(cut(), "Mia_01");
    await step(1);
    assert(head().quaternion.x > .06, "the new rig takes over near the peak of a nod");
    assert(!fixture.appliedLooks.some(look => look.appearance.hair === "Hazel_01"));

    await choose("Space_Buns");
    await step(17);
    assert.equal(cut(), "Mia_01", "finish settling the nod before starting the next gesture");
    await step(11);
    assert.equal(cut(), "Space_Buns");
    await step(1);
    assert(head().quaternion.y < -.10, "the next cut glances to the other side");
    await step(24);
    assert(atRest(), "the new cut settles to the base pose without accumulating rotation");

    await choose("natural");
    await step(12);
    assert.equal(cut(), "natural");
    await step(1);
    assert(head().quaternion.z < -.06, "the fourth response is a head tilt");
    await step(24);
    await choose("Hazel_01");
    await step(9);
    assert.equal(cut(), "Hazel_01");
    await step(1);
    assert(head().quaternion.y > .10, "the cycle returns to the first response");
    await step(24);

    await choose("Space_Buns");
    await step(3);
    assert.equal(cut(), "Hazel_01");
    await act(async () => preferences.setState({ reducedMotion: true }));
    assert.equal(cut(), "Space_Buns", "reduced motion commits the pending cut immediately");
    await step(1);
    assert(atRest());
  } finally {
    await act(async () => renderer.unmount());
    if (vite) await vite.close();
    dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test("the fitting room keeps the last complete outfit until the latest selection is ready", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
  const globals = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  const caught = [];
  const renderer = createRoot(document.getElementById("root"), { onCaughtError: error => caught.push(error.message) });
  let vite;
  try {
    vite = await wardrobePreviewServer();
    const { GarageDriver } = await vite.ssrLoadModule("/src/game/characters/GarageDriver.tsx");
    const { DEFAULT_CHARACTER } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { getWardrobeGarment } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarments.ts");
    const { useCharacterPreviewStore: preview } = await vite.ssrLoadModule("/src/game/characters/characterPreviewStore.ts");
    const { committed, prepared, appliedLooks, loadedGarments, loadedBodies, assetReads,
      makeAssetAvailable, makeVillageAvailable, makeGarmentAvailable, makeCorsetAvailable, delayAsset } =
      await vite.ssrLoadModule("virtual:wardrobe-preview");
    const url = id => getWardrobeGarment(id).url;
    makeVillageAvailable("village");
    makeGarmentAvailable(url("skirt-01"));
    makeGarmentAvailable(url("bowtie-01"));
    const second = delayAsset(url("skirt-02"), () => makeGarmentAvailable(url("skirt-02")));
    const third = delayAsset(url("skirt-03"), () => makeGarmentAvailable(url("skirt-03")));
    const fourth = delayAsset(url("skirt-04"));
    const incompatibleSkirt = url("gothic-skirt-04");
    const incompatible = delayAsset(incompatibleSkirt, () => makeGarmentAvailable(incompatibleSkirt, { shape: "reordered" }));
    const wardrobe = { set: "gothic-02", shirt: "none", waist: "over" };
    const nextBase = delayAsset(wardrobe.set);
    const choose = (skirt, wardrobe, props = {}) => act(async () => renderer.render(createElement(GarageDriver, {
      choice: { ...DEFAULT_CHARACTER, garments: { skirt, bow: "bowtie-01" }, wardrobe },
      previewPacks: true, upright: true, ...props,
    })));
    const rendered = () => [...document.querySelectorAll("[data-outfit]")].map(node => node.dataset.outfit);
    const model = () => document.querySelector("[data-model]")?.dataset.model;
    const status = () => document.querySelector('[role="status"]')?.textContent;

    await choose("skirt-01");
    assert.deepEqual(rendered(), ["village skirt-01 bowtie-01"]);
    const firstModel = model();
    assetReads.length = 0;
    await choose("skirt-02");
    await choose("skirt-03");
    assert.equal(model(), firstModel);
    assert.equal(status(), "Loading garments");
    assert.deepEqual(new Set(assetReads), new Set([url("skirt-02"), url("skirt-03")]),
      "choosing another skirt reads the pending assets and reuses the base and bow sources");
    await act(async () => third());
    assert.deepEqual(rendered(), ["village skirt-03 bowtie-01"]);
    const thirdModel = model();
    await act(async () => second());
    assert.equal(model(), thirdModel, "a late result does not rebuild or replace the latest outfit");

    await choose("gothic-skirt-04");
    assert.equal(status(), "Loading garments");
    await act(async () => incompatible());
    assert.equal(model(), thirdModel, "a GLB that loads without a compatible garment cannot replace the visible outfit");
    assert.equal(status(), "Garment unavailable");

    await choose("skirt-04");
    await act(async () => fourth(true));
    assert.equal(model(), thirdModel);
    assert.equal(status(), "Garment unavailable");
    await choose("skirt-03", wardrobe);
    assert.equal(model(), thirdModel, "loading a new base also keeps the previous complete outfit");
    await act(async () => nextBase(true));
    assert.equal(model(), thirdModel);
    assert.equal(status(), "Character model unavailable");
    assert.deepEqual(prepared, ["village skirt-01 bowtie-01", "village skirt-03 bowtie-01"]);
    assert.deepEqual(committed, prepared, "only one complete replacement commits");

    const removedHat = { ...DEFAULT_CHARACTER, garments: { skirt: "skirt-03", bow: "bowtie-01" }, removedClothing: ["hat"] };
    await choose("skirt-03", undefined, { choice: removedHat });
    const withoutHat = model();
    assert.notEqual(withoutHat, thirdModel, "changing a removal prepares the revised outfit");
    assetReads.length = 0;
    await choose("skirt-03", undefined, { choice: {
      ...removedHat, removedClothing: ["hat"], appearance: { ...DEFAULT_CHARACTER.appearance, color: "#826911" },
    } });
    assert.equal(model(), withoutHat, "redyeing an equivalent fit keeps the same skinned character");
    assert.equal(appliedLooks.at(-1).appearance.color, "#826911", "the new dye still reaches the mounted rig");
    assert.deepEqual(assetReads, [], "redyeing leaves the completed asset loaders unmounted");

    const { tick } = await vite.ssrLoadModule("virtual:wardrobe-preview");
    const { usePreferencesStore: preferences } = await vite.ssrLoadModule("/src/store/preferences/preferencesStore.ts");
    await act(async () => {
      preferences.setState({ reducedMotion: false });
      preview.setState({ dressingRoom: true, camera: "Full body", playbackPaused: false, emote: null, insideCar: false });
    });
    await choose("skirt-01");
    assert.equal(model(), withoutHat, "keep the old outfit for the reaching pose");
    await act(async () => tick(3));
    assert.equal(model(), withoutHat, "a long first frame cannot skip the reach");
    await act(async () => { for (let i=0; i<42; i++) tick(1/60); });
    assert.deepEqual(rendered(), ["village skirt-01 bowtie-01"]);
    await act(async () => preferences.setState({ reducedMotion: true }));
    await choose("skirt-03");
    assert.deepEqual(rendered(), ["village skirt-03 bowtie-01"], "reduced motion skips the gesture");
    await act(async () => {
      preview.setState({ dressingRoom: false });
      preferences.setState({ reducedMotion: false });
    });

    const secondGothic = getWardrobeGarment("gothic-skirt-02");
    const thirdGothic = getWardrobeGarment("gothic-skirt-03");
    makeGarmentAvailable(secondGothic.url);
    makeGarmentAvailable(thirdGothic.url);
    makeGarmentAvailable(secondGothic.revisionUrl, { name: "CLOTH_GOTHIC_SKIRT_02", shape: "reordered" });
    const thirdRevision = delayAsset(thirdGothic.revisionUrl);
    await choose(secondGothic.id);
    assert.deepEqual(rendered(), ["village gothic-skirt-02 bowtie-01"]);
    assert.deepEqual(loadedGarments.at(-1)[0], [secondGothic.url, false],
      "a named override on a different rig falls back to the fitted original");
    await choose(thirdGothic.id);
    await act(async () => thirdRevision(true));
    assert.deepEqual(rendered(), ["village gothic-skirt-03 bowtie-01"]);
    assert.deepEqual(loadedGarments.at(-1)[0], [thirdGothic.url, false],
      "a missing override falls back to the fitted original");
    assert.equal(status(), undefined);

    // A failed standalone corset can use the bundled garment and body.
    await act(async () => renderer.render(null));
    makeVillageAvailable("village", "cut");
    const standaloneUrl = "/models/characters/female/wardrobe/corsets/gothic-05.garage.glb";
    const standalone = delayAsset(standaloneUrl);
    delayAsset("/models/characters/female/wardrobe/vesper-body.glb");
    const bundleUrl = "/models/characters/wardrobe/gothic-05.garage.glb";
    const bundle = delayAsset(bundleUrl, () => makeCorsetAvailable(bundleUrl, { donor: "full" }));
    const wardrobeTrial = { set: "gothic-05", shirt: "none", waist: "over" };
    await choose(undefined, undefined, { choice: { ...DEFAULT_CHARACTER, wardrobeTrial } });
    assert.equal(status(), "Loading garments");
    await act(async () => standalone(true));
    assert.equal(status(), "Loading garments");
    await act(async () => bundle());
    assert.deepEqual(loadedBodies.at(-1), [bundleUrl, bundleUrl]);
    assert.equal(status(), undefined);

    // Keep the stock actor mounted until a compatible donor replaces the rejected ones.
    await act(async () => renderer.render(null));
    const fittingBodyUrl = "/models/characters/female/wardrobe/vesper-body.glb";
    const fittingBody = delayAsset(fittingBodyUrl, () => makeAssetAvailable(fittingBodyUrl, "non-indexed"));
    const legacyBodyUrl = "/models/characters/wardrobe/gothic-02.mobile.glb";
    const legacyBody = delayAsset(legacyBodyUrl);
    const lacedBundleUrl = "/models/characters/wardrobe/gothic-01.garage.glb";
    for (const tier of ["garage", "mobile"]) {
      makeAssetAvailable("/models/characters/female/wardrobe/corsets/gothic-laced-bodice." + tier + ".glb", false);
    }
    makeCorsetAvailable(lacedBundleUrl, { donor: "reordered" });
    await choose(undefined, undefined, { choice: DEFAULT_CHARACTER });
    const stockModel = model();
    assert(stockModel);
    await choose(undefined, undefined, { choice: { ...DEFAULT_CHARACTER, wardrobeTrial: { ...wardrobeTrial, set: "gothic-01" } } });
    assert.equal(status(), "Loading garments");
    assert.equal(model(), stockModel);
    await act(async () => fittingBody());
    assert.equal(status(), "Loading garments");
    assert.equal(model(), stockModel);
    await act(async () => legacyBody());
    assert.deepEqual(loadedBodies.at(-1), [legacyBodyUrl, lacedBundleUrl]);
    assert.notEqual(model(), stockModel);
    assert.equal(status(), undefined);

    // Fresh mounts use their original context-specific loading and error states.
    await act(async () => renderer.render(null));
    const victoryBase = delayAsset("village-full", () => makeVillageAvailable("village-full"));
    await choose(undefined, undefined, { victory: { id: "001", onFinish() {} } });
    assert(document.querySelector("[data-victory-loading]"));
    await act(async () => victoryBase());
    assert.deepEqual(rendered(), ["village-full bowtie-01"]);
    assert.equal(document.querySelector("[data-victory-loading]"), null);
    await act(async () => renderer.render(null));
    const menuBase = delayAsset("village");
    await choose(undefined, undefined, { choice: { ...DEFAULT_CHARACTER, garments: { skirt: "village-skirt" } } });
    assert.equal(status(), "Loading driver");
    await act(async () => menuBase(true));
    assert.deepEqual(rendered(), ["village-full village-skirt"]);
    assert.deepEqual(loadedGarments.at(-1), [["village-full", false]], "the Village piece uses the same fallback model");
    assert.equal(status(), undefined);
    await act(async () => renderer.render(null));
    const cockpitBase = delayAsset("village");
    const cockpitFallback = delayAsset("village-full");
    preview.setState({ insideCar: true });
    await choose(undefined, undefined, { upright: false, cockpit: {} });
    assert.equal(status(), "Loading driver");
    await act(async () => cockpitBase(true));
    assert.equal(status(), "Loading driver");
    await act(async () => cockpitFallback(true));
    assert.deepEqual(rendered(), []);
    assert.equal(preview.getState().insideCar, false);
    assert.equal(preview.getState().cockpitError, "The character model is unavailable.");
    assert.deepEqual(caught, ["Unavailable " + url("skirt-04"), "Unavailable gothic-02",
      "Unavailable " + thirdGothic.revisionUrl, "Unavailable " + standaloneUrl, "Unavailable village",
      "Unavailable village", "Unavailable village-full"]);
  } finally {
    await act(async () => renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
