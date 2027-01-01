import assert from "node:assert/strict";
import test from "node:test";
import originalsCatalog from "../../packages/wardrobe-catalog/rook-original-outfits.json" with { type: "json" };
import layerCatalog from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import hoodHair from "../../packages/wardrobe-catalog/rook-layer-support.json" with { type: "json" };
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { openApparelCategory, selectColorChannel } from "./fixtures/apparel-navigation.mjs";

const preferred = "/models/characters/male/rook/rook-dorian.v1.glb";
const server = () => createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
  define: { __ROOK_DORIAN_ENABLED__: "true", __ROOK_MODEL_URL__: JSON.stringify(preferred),
    __ROOK_PORTRAIT_URL__: JSON.stringify(preferred), __STAGING_ASSET_RELEASE__: "null",
    __ROOK_LAYER_ASSET_PATHS__: JSON.stringify([hoodHair.url, ...layerCatalog.filter(item => item.source === "medieval" && item.id !== "rook-medieval:kaftan-05").map(item => item.url)]),
    __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(originalsCatalog.map(item => item.id)) } });

test("accessory Equip copies only the selected accessory and dye across a pending outfit", async () => {
  const vite = await server();
  try {
    const { applyWardrobeItem } = await vite.ssrLoadModule("/src/game/characters/applyWardrobeItem.ts");
    const { characterAppearance, characterLook, ROOK_ID } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { wornClothing } = await vite.ssrLoadModule("/src/game/characters/clothingPieces.ts");
    const saved = { id: ROOK_ID, outfit: "night-run", prop: "shop-bag", identity: "nonbinary",
      appearance: { ...characterAppearance(null), skin: "deep", eyes: "emerald", hair_color: "red",
        glasses: "round", headwear: "hat", item_colors: {
          "round:glasses": { color: "#204060", accent: "#80a0c0" },
          "shop-bag:bag": { color: "#785634" },
          "night-run:hat": { color: "#192837" },
          "night-run:shirt": { color: "#223344" },
        } } };
    const original = structuredClone(saved);
    const trial = { ...saved, outfit: "race-crew", prop: undefined,
      appearance: { ...saved.appearance, skin: "fair", eyes: "sapphire", hair_color: "blonde",
        glasses: "aviator", headwear: "none", item_colors: {
          ...saved.appearance.item_colors, "aviator:glasses": { color: "#abc123", accent: "#456def" },
          "race-crew:hat": { color: "#fedcba" }, "race-crew:shirt": { color: "#112233" },
        } } };
    for (const slot of ["glasses", "headwear", "prop"]) {
      const equipped = applyWardrobeItem(saved, trial, slot);
      assert.equal(equipped.id, ROOK_ID);
      assert.equal(equipped.outfit, saved.outfit, "an accessory does not equip the outfit trial");
      assert.equal(equipped.identity, saved.identity);
      for (const field of ["skin", "eyes", "hair_color"]) assert.equal(equipped.appearance[field], saved.appearance[field], field);
      assert.equal(equipped.appearance.glasses, slot === "glasses" ? "aviator" : "round");
      assert.equal(equipped.appearance.headwear, slot === "headwear" ? "none" : "hat");
      assert.equal(equipped.prop, slot === "prop" ? undefined : "shop-bag");
      assert.deepEqual(equipped.appearance.item_colors["night-run:shirt"], saved.appearance.item_colors["night-run:shirt"]);
      assert.equal(equipped.appearance.item_colors["race-crew:shirt"], undefined);
      if (slot === "glasses") assert.deepEqual(equipped.appearance.item_colors["aviator:glasses"], trial.appearance.item_colors["aviator:glasses"]);
      if (slot === "headwear") assert.deepEqual(equipped.appearance.item_colors["night-run:hat"], trial.appearance.item_colors["race-crew:hat"],
        "legacy outfit-scoped hat dye lands on the equipped outfit");
      const continuedTrial = applyWardrobeItem(trial, trial, slot);
      assert.equal(continuedTrial.outfit, "race-crew");
      assert.equal(continuedTrial.appearance.skin, "fair");
      assert.equal(continuedTrial.appearance.eyes, "sapphire");
      const restored = JSON.parse(JSON.stringify(equipped));
      assert.equal(characterLook(restored).character.id, ROOK_ID);
      assert.equal(characterLook(restored).appearance.glasses, equipped.appearance.glasses);
      assert.equal(wornClothing(restored).includes("bag"), slot !== "prop");
      assert(wornClothing(restored).includes("glasses"));
    }
    const reset = applyWardrobeItem(saved, { ...trial, appearance: {
      ...trial.appearance, glasses: "round", item_colors: { "race-crew:shirt": { color: "#334455" } },
    } }, "glasses");
    assert.equal(reset.appearance.item_colors["round:glasses"], undefined, "reset is limited to this style's dye");
    assert.deepEqual(reset.appearance.item_colors["shop-bag:bag"], saved.appearance.item_colors["shop-bag:bag"]);
    assert.deepEqual(saved, original, "Discard can always reuse the untouched equipped look");
  } finally { await vite.close(); }
});

test("Rook browses every layer, dyes, removes and equips independent pieces while preserving accessories and saved looks", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const originals = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  HTMLElement.prototype.scrollIntoView = () => {};
  HTMLElement.prototype.attachEvent = () => {};
  HTMLElement.prototype.detachEvent = () => {};
  let vite, root, client;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await server();
    const { CharacterPage } = await vite.ssrLoadModule("/src/game/characters/CharacterPage.tsx");
    const { confirmRookWardrobe } = await vite.ssrLoadModule("/src/game/characters/rookVisualState.ts");
    const { characterAppearance, characterLook, ROOK_ID } = await vite.ssrLoadModule("/src/game/characters/characterCatalog.ts");
    const { useSocialStore: social } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
    const { useUIStore: ui } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
    const { useCharacterPreviewStore: camera } = await vite.ssrLoadModule("/src/game/characters/characterPreviewStore.ts");
    client = await vite.ssrLoadModule("/src/net/socialClient.ts");
    const saved = { id: ROOK_ID, outfit: "night-run", prop: "shop-bag",
      appearance: { ...characterAppearance(null), skin: "deep", eyes: "emerald", glasses: "round", headwear: "hat",
        item_colors: { "round:glasses": { color: "#204060", accent: "#80a0c0" }, "night-run:shirt": { color: "#223344" } } } };
    const requests = [], previews = [];
    client.setSocialConnection({ readyState: WebSocket.OPEN, send: value => requests.push(JSON.parse(value)) });
    social.setState({ view: { profile: { id: "rook-props-test", name: "Rook", progression: { character: saved } } } });
    ui.getState().setScreen("heroes");
    const beforeClose = { current: null }, wardrobeNavigation = { current: null };
    root = createRoot(document.querySelector("#root"));
    const props = { beforeClose, wardrobeNavigation, onReady: () => {}, onPreview: choice => previews.push(choice) };
    const show = tab => act(async () => root.render(h(CharacterPage, { ...props, tab })));
    const back = () => act(async () => assert(wardrobeNavigation.current.back()));
    const click = async selector => {
      if (document.querySelector(selector)?.closest(".dressing-wardrobe[hidden]")) await back();
      await act(async () => {
        const control = document.querySelector(selector);
        assert(control && !control.closest("[hidden]"), selector);
        control.click();
      });
    };
    const open = (category, layer) => openApparelCategory(category, {
      back, click, showSection: section => show(section === "apparel" ? "appearance" : section),
    }, layer);
    const current = () => previews.at(-1);
    const acceptAndEquip = async () => {
      const button = document.querySelector('.dressing-details [data-equip-outfit]');
      assert(button.disabled, "a previous rig cannot confirm the new selection");
      await act(async () => confirmRookWardrobe(current().outfit, current().rookWardrobe));
      assert.equal(button.disabled, false, "the exact rendered snapshot enables Equip");
      await click('.dressing-details [data-equip-outfit]');
    };
    const confirm = async () => {
      const request = requests.at(-1);
      await act(async () => {
        client.receiveSocialResult({ request_id: request.request_id, ok: true, data: { character: request.character } });
        assert(await beforeClose.current());
      });
      return JSON.parse(JSON.stringify(request.character));
    };
    await show("appearance");
    const layers = [...document.querySelectorAll("[data-rook-layers] [data-apparel-entry]")];
    assert.deepEqual(layers.map(tile => tile.dataset.apparelEntry), ["outfits", "middle", "outer", "overwear"]);
    assert.deepEqual(layers.map(tile => tile.getAttribute("aria-label")), ["Outfits", "Shirts & tunics", "Bottoms & shoes", "Coats & vests"]);
    await click('[data-apparel-entry="overwear"]');
    assert.equal(document.querySelector(".dressing-catalog").hidden, false);
    assert.deepEqual([...document.querySelectorAll(".apparel-collection-title")].map(el => el.textContent), ["Layers over Dorian shirts", "Wear alone"]);
    await back();
    assert.equal(document.activeElement.dataset.apparelEntry, "overwear");
    for (const tile of layers) {
      const image = tile.querySelector("img");
      assert.ok(image.src.includes("rook-" + tile.dataset.apparelEntry + ".webp"));
      assert.equal(image.alt, "");
      assert.equal(tile.querySelector(".wardrobe-thumbnail"), null, "layer artwork needs no model render");
      assert.equal(tile.textContent, tile.getAttribute("aria-label"));
    }
    const slotMenus = [
      ["tops", "middle", ["top"]], ["outfits", "overwear", ["outer"]], ["trousers", "outer", ["pants"]],
      ["footwear", "outer", ["shoes"]], ["waistwear", "outer", ["waist"]], ["ties", undefined, ["tie"]],
      ["harnesses", undefined, ["harness"]], ["mantles", undefined, ["mantle"]], ["belts", undefined, ["belt"]],
      ["pouches", undefined, ["pouch"]], ["bracers", undefined, ["leftArm", "rightArm"]],
    ];
    const tileIds = () => [...document.querySelectorAll('.dressing-catalog [data-wardrobe-item]')].map(node => node.dataset.wardrobeItem);
    const everyday = () => click("[data-rook-everyday]");
    const archive = () => click("[data-rook-archive]");
    const move = () => click("[data-rook-move]");
    const initial = new Set(["dorian-original-02:shirt", "dorian-original-06:shirt", "dorian-original-07:shirt",
      "dorian-original-06:pants", "dorian-original-06:shoes", "dorian-original-06:collar",
      "dorian-original-01:coat", "dorian-original-04:coat", "rook-leather-jacket:coat",
      "rook-medieval:jacket-01", "rook-medieval:gambeson-02"]);
    const wearing = new Set(["rook-base:shirt", "rook-base:pants", "rook-base:shoes", "rook-base:belt"]);
    const standalone = new Set(["jacket-01", "gambeson-01", "gambeson-02", "gambeson-03", "gambeson-04",
      "gambeson-01-vol-2", "outfit-07"].map(key => "rook-medieval:" + key));
    for (const [category, layer, slots] of slotMenus) {
      await open(category, layer);
      const expected = layerCatalog.filter(item => slots.includes(standalone.has(item.id) ? "outer" : item.slot)).map(item => item.id);
      assert.deepEqual(tileIds().sort(), [...expected.filter(id => initial.has(id) || wearing.has(id)), ...slots.map(slot => "rook-empty:" + slot)].sort(), category);
      const dailyOriginals = tileIds().filter(id => id.startsWith("dorian-original-"));
      await archive();
      assert.deepEqual(tileIds().sort(), expected.filter(id => !initial.has(id)).sort(), category + " archive");
      if (category === "trousers" || category === "footwear") {
        const slot = category === "trousers" ? "pants" : "shoes";
        assert.deepEqual(dailyOriginals, ["dorian-original-06:" + slot]);
        const archivedOriginals = tileIds().filter(id => id.startsWith("dorian-original-"));
        assert.deepEqual([...dailyOriginals, ...archivedOriginals].sort(),
          expected.filter(id => id.startsWith("dorian-original-")).sort(),
          "every original donor ID remains visible across the current Everyday and Archive shelves");
      }
    }
    await open("outfits");
    assert.deepEqual(tileIds().sort(), [...originalsCatalog.map(row => row.id), "night-run"].sort());
    assert.match(document.querySelector('[data-wardrobe-item="night-run"]').textContent, /Archived/);
    await archive();
    assert.equal(new Set(tileIds()).size, 9);
    assert(tileIds().includes("rook-set-04") && tileIds().includes("race-crew"));
    await click('[data-wardrobe-item="rook-set-04"]');
    await move();
    await click('.dressing-details [data-discard-outfit-preview]');
    await everyday();
    assert(tileIds().includes("rook-set-04"));
    await open("outfits", "overwear");
    assert(!tileIds().includes("rook-medieval:vest-outfit-04"), "keeping a preset leaves its standalone parts in Archive");
    await open("outfits");
    await click('[data-wardrobe-item="rook-set-04"]');
    await move();
    await click('.dressing-details [data-discard-outfit-preview]');
    assert(!tileIds().includes("rook-set-04"));
    await open("tops");
    await archive();
    assert.equal(document.querySelector('[data-wardrobe-item="rook-medieval:kaftan-05"]').getAttribute("aria-description"), "Pack not installed");
    await click('[data-wardrobe-item="rook-medieval:kaftan-05"]');
    assert(document.querySelector('[data-rook-move]').disabled);
    await back();
    await everyday();
    await click('[data-wardrobe-item="dorian-original-06:shirt"]');
    const snapshot = structuredClone(current());
    await move();
    assert.deepEqual(current(), snapshot, "archiving does not change the preview");
    assert.equal(document.querySelector('[data-rook-move]').textContent, "Keep in Everyday");
    await back();
    assert.equal(document.activeElement.dataset.wardrobeItem, "dorian-original-06:shirt");
    assert.match(document.activeElement.textContent, /Archived/, "a worn archived piece remains removable");
    await click('.dressing-wardrobe [data-discard-outfit-preview]');
    await show("accessories");
    await open("tops");
    assert(!tileIds().includes("dorian-original-06:shirt"), "archiving survives leaving the tab");
    const profile = social.getState().view.profile;
    const switchSlot = async id => {
      await act(async () => social.setState({ view: { profile: { ...profile, active_character_id: id } } }));
      await open("tops");
    };
    await switchSlot("alternate");
    assert(tileIds().includes("dorian-original-06:shirt"), "another career has its own shortlist");
    const priorKey = "avensky-rook-everyday-v1:" + JSON.stringify([profile.id, "custom"]);
    const priorList = JSON.stringify(["rook-medieval:jacket-01"]);
    localStorage.setItem(priorKey, priorList);
    await switchSlot("custom");
    await open("outfits", "overwear");
    assert(tileIds().includes("rook-medieval:jacket-01"));
    assert(!tileIds().includes("rook-medieval:gambeson-02"), "new defaults leave a customized shortlist intact");
    await archive();
    assert(tileIds().includes("rook-medieval:gambeson-02"), "Split coat remains available in Archive");
    assert.equal(localStorage.getItem(priorKey), priorList);
    await switchSlot(null);
    assert(!tileIds().includes("dorian-original-06:shirt"));
    await archive();
    await click('[data-wardrobe-item="dorian-original-06:shirt"]');
    await move();
    assert.equal(document.querySelector('[data-rook-move]').textContent, "Move to Archive");
    await click('.dressing-details [data-discard-outfit-preview]');
    await open("tops");
    assert(tileIds().includes("dorian-original-06:shirt"), "restoring the shirt survives Discard");
    await click('[data-wardrobe-item="dorian-original-06:shirt"]');
    assert.equal(current().outfit, "night-run", "choosing a shirt preserves the equipped preset's identity");
    assert.deepEqual(current().rookWardrobe.slots, { top: "dorian-original-06:shirt", pants: "rook-base:pants", belt: "rook-base:belt", shoes: "rook-base:shoes" });
    assert.equal(camera.getState().selectedPiece, "shirt");
    assert.equal(requests.length, 0);
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.equal(current().rookWardrobe, undefined, "Discard restores the existing player's equipped set");
    await open("outfits");
    await archive();
    await click('[data-wardrobe-item="race-crew"]');
    assert.equal(current().outfit, "race-crew");
    assert.equal(requests.length, 0);
    await open("glasses");
    assert.equal(document.querySelector("[data-rook-archive]"), null);
    assert.deepEqual([...document.querySelectorAll('[data-wardrobe-item^="glasses:"]')].map(node => node.dataset.wardrobeItem),
      ["glasses:none", "glasses:round", "glasses:aviator"]);
    assert.equal(document.querySelector('[data-category="headwear"]'), null,
      "the native Rook catalog does not offer a hat absent from both authored models");
    await click('[data-wardrobe-item="glasses:aviator"]');
    assert.equal(current().appearance.glasses, "aviator");
    assert.equal(current().outfit, "race-crew");
    assert.equal(camera.getState().selectedPiece, "glasses");
    await click("[data-apparel-open-color]");
    await selectColorChannel("Main");
    await click('[aria-label="Main color: Crimson"]');
    const previewDye = structuredClone(current().appearance.item_colors["aviator:glasses"]);
    assert(previewDye?.color);
    assert.equal(requests.length, 0, "choosing and dyeing glasses remains a preview");
    await click("[data-discard-item-preview]");
    assert.equal(current().appearance.glasses, "round");
    assert.equal(current().appearance.item_colors["aviator:glasses"], undefined);
    assert.equal(current().outfit, "race-crew", "Discard preserves the independent clothing draft");
    assert.equal(document.activeElement.dataset.wardrobeItem, "glasses:aviator");
    await click('[data-wardrobe-item="glasses:aviator"]');
    await click("[data-apparel-open-color]");
    await selectColorChannel("Main");
    await click('[aria-label="Main color: Crimson"]');
    await click("[data-equip-item]");
    assert.equal(requests.length, 1);
    const equipped = await confirm();
    assert.equal(equipped.id, ROOK_ID);
    assert.equal(equipped.outfit, "night-run", "Equip glasses does not save Race crew");
    assert.equal(equipped.appearance.glasses, "aviator");
    assert.deepEqual(equipped.appearance.item_colors["aviator:glasses"], previewDye);
    assert.deepEqual(equipped.appearance.item_colors["round:glasses"], saved.appearance.item_colors["round:glasses"]);
    assert.equal(equipped.appearance.skin, saved.appearance.skin);
    assert.equal(equipped.appearance.eyes, saved.appearance.eyes);
    assert.equal(equipped.appearance.headwear, "hat", "a dormant saved legacy ID is retained");
    assert.equal(equipped.prop, "shop-bag");
    assert.equal(current().outfit, "race-crew");
    assert.equal(current().appearance.glasses, "aviator");
    assert.equal(characterLook(equipped).appearance.glasses, "aviator");
    await click('[data-wardrobe-item="glasses:none"]');
    assert.equal(current().appearance.glasses, "none");
    assert.equal(requests.length, 1, "taking off glasses also requires Equip");
    await back();
    assert.equal(current().appearance.glasses, "aviator", "Back discards only the glasses preview");
    await open("props");
    assert.deepEqual([...document.querySelectorAll('[aria-label="Handheld props"] [data-wardrobe-item]')]
      .map(node => node.dataset.wardrobeItem), ["empty-hands", "shop-bag"]);
    await click('[data-wardrobe-item="empty-hands"]');
    assert.equal(current().prop, undefined);
    await show("emotes");
    assert.equal(current().prop, undefined, "the staged prop survives a motion preview");
    await show("accessories");
    await click("[data-discard-item-preview]");
    assert.equal(current().prop, "shop-bag");
    assert.equal(current().outfit, "race-crew");
    await click('[data-wardrobe-item="empty-hands"]');
    await click("[data-equip-item]");
    const handsFree = await confirm();
    assert.equal(handsFree.prop, undefined);
    assert.equal(handsFree.appearance.glasses, "aviator");
    assert.equal(handsFree.outfit, "night-run");
    assert.equal(current().outfit, "race-crew");
    assert.equal(requests.length, 2);
    await open("ties");
    await click('[data-wardrobe-item="dorian-original-06:collar"]');
    assert.equal(current().outfit, "race-crew");
    assert.equal(current().rookWardrobe.slots.tie, "dorian-original-06:collar");
    assert.equal(current().rookWardrobe.slots.top, "rook-base:shirt");
    assert.equal(camera.getState().selectedPiece, "collar");
    await click("[data-apparel-open-color]");
    await selectColorChannel("Tint");
    await click('[aria-label="Tint color: Crimson"]');
    const tieDye = current().rookWardrobe.dyes["dorian-original-06:collar"];
    assert.ok(tieDye.color, "the tie has its own dye");
    assert.equal(requests.length, 2);
    await acceptAndEquip();
    const tieOutfit = await confirm();
    assert.equal(tieOutfit.rookWardrobe.slots.tie, "dorian-original-06:collar");
    assert.equal(tieOutfit.rookWardrobe.slots.top, "rook-base:shirt");
    assert.deepEqual(tieOutfit.rookWardrobe.dyes["dorian-original-06:collar"], tieDye);
    assert.equal(tieOutfit.appearance.glasses, "aviator");
    assert.deepEqual(tieOutfit.appearance.item_colors["night-run:shirt"], saved.appearance.item_colors["night-run:shirt"]);
    assert.equal(requests.length, 3);

    const lower = { pants: "rook-base:pants", belt: "rook-base:belt", shoes: "rook-base:shoes" };
    const previewTorso = async (category, slot, id, keep = {}) => {
      await open(category, slot === "outer" ? "overwear" : undefined);
      if (!tileIds().includes(id)) await archive();
      await click(`[data-wardrobe-item="${id}"]`);
      assert.deepEqual(current().rookWardrobe.slots, { ...lower, ...keep, [slot]: id }, `Preview ${id}`);
    };
    const coat = keep => previewTorso("outfits", "outer", "dorian-original-01:coat", keep);
    const shirt = keep => previewTorso("tops", "top", "dorian-original-06:shirt", keep);
    const harness = () => previewTorso("harnesses", "harness", "dorian-original-06:harness");
    await coat();
    assert.match(document.querySelector(".dressing-details").textContent,
      /Also in this preview.*Remove Fitted shirt.*Remove Tie/);
    await shirt({ outer: "dorian-original-01:coat" });
    assert.equal(document.querySelector("[data-rook-layer-note]").textContent, "Long coat over collared shirt.");
    await click("[data-wear-separately]");
    assert.deepEqual(current().rookWardrobe.slots, { ...lower, top: "dorian-original-06:shirt" });
    await coat({ top: "dorian-original-06:shirt" });
    assert.equal(document.querySelector("[data-rook-layer-note]").textContent, "Long coat over collared shirt.");
    await click("[data-wear-separately]");
    assert.deepEqual(current().rookWardrobe.slots, { ...lower, outer: "dorian-original-01:coat" });
    await shirt({ outer: "dorian-original-01:coat" });
    await previewTorso("outfits", "outer", "rook-leather-jacket:coat", { top: "dorian-original-06:shirt" });
    assert.equal(document.querySelector("[data-rook-layer-note]").textContent, "Leather jacket over collared shirt.");
    await click("[data-wear-separately]");
    assert.deepEqual(current().rookWardrobe.slots, { ...lower, outer: "rook-leather-jacket:coat" });
    assert.match(document.querySelector("[data-rook-layer-note]").textContent, /over the collared shirt/);
    await shirt({ outer: "rook-leather-jacket:coat" });
    await previewTorso("ties", "tie", "dorian-original-06:collar",
      { top: "dorian-original-06:shirt", outer: "rook-leather-jacket:coat" });
    assert.equal(document.querySelector("[data-rook-layer-note]").textContent, "Leather jacket over collared shirt and tie.");
    await open("outfits", "overwear");
    await click('[data-wardrobe-item="rook-medieval:gambeson-02"]');
    assert.match(document.querySelector("[data-rook-layer-note]").textContent, /Worn alone/);
    assert.deepEqual(current().rookWardrobe.slots, { ...lower, top: "rook-medieval:gambeson-02" });
    await open("tops");
    await click('[data-wardrobe-item="rook-empty:top"]');
    assert.equal(current().rookWardrobe.slots.top, "rook-medieval:gambeson-02");
    await open("outfits", "overwear");
    assert.equal(document.querySelector('[data-wardrobe-item="rook-medieval:gambeson-02"]').getAttribute("aria-pressed"), "true");
    await click('[data-wardrobe-item="rook-empty:outer"]');
    assert.deepEqual(current().rookWardrobe.slots, lower);
    await shirt();
    await harness();
    await coat();
    await harness();
    await shirt();
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.deepEqual(current().rookWardrobe, tieOutfit.rookWardrobe, "Discard restores the shirt, tie and saved dyes");
    assert.equal(requests.length, 3, "switching torso pieces and discarding never sends an equip request");

    await open("outfits");
    await archive();
    await click('[data-wardrobe-item="rook-set-04"]');
    assert.equal(current().rookWardrobe.slots.top, "rook-medieval:outfit-04");
    await open("outfits", "overwear");
    await click('[data-wardrobe-item="rook-medieval:vest-outfit-04"]');
    await click('[data-wear-separately]');
    assert.equal(current().rookWardrobe.slots.outer, "rook-medieval:vest-outfit-04");
    assert.equal(current().rookWardrobe.slots.top, undefined);
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.deepEqual(current().rookWardrobe, tieOutfit.rookWardrobe);
    await open("outfits");
    await archive();
    await click('[data-wardrobe-item="rook-set-06"]');
    assert.deepEqual(current().rookWardrobe.slots, { top: "rook-medieval:outfit-06", pants: "rook-base:pants", shoes: "rook-base:shoes",
      mantle: "rook-medieval:gorget-outfit-06", leftArm: "rook-medieval:armband-06-left", rightArm: "rook-medieval:armband-06-right" });
    await open("bracers");
    await click('[data-wardrobe-item="rook-medieval:armband-06-left"]');
    await click("[data-apparel-open-color]");
    await selectColorChannel("Metal");
    await click('[aria-label="Metal color: Crimson"]');
    const armDye = current().rookWardrobe.dyes["rook-medieval:armband-06-left"].metal;
    assert.ok(armDye);
    assert.equal(current().rookWardrobe.dyes["rook-medieval:armband-06-right"], undefined);
    await open("bracers");
    await click('[data-wardrobe-item="rook-empty:rightArm"]');
    assert.equal(current().rookWardrobe.slots.rightArm, undefined);
    assert.equal(current().rookWardrobe.slots.leftArm, "rook-medieval:armband-06-left");
    await open("outfits", "overwear");
    await archive();
    await click('[data-wardrobe-item="rook-medieval:outfit-07"]');
    assert.equal(document.querySelector(".dressing-details [data-apparel-title]").textContent, "Split-front coat");
    assert.equal(current().rookWardrobe.slots.leftArm, undefined, "changing the supporting tunic releases its fitted arm band");
    await open("bracers");
    await archive();
    await click('[data-wardrobe-item="rook-medieval:armband-06-left"]');
    assert.equal(current().rookWardrobe.slots.top, "rook-medieval:outfit-06", "the arm band previews its required quilted tunic");
    assert.match(document.querySelector(".dressing-details").textContent, /Also in this preview.*Quilted tunic/);
    assert.equal(requests.length, 3);
    await open("outfits");
    await archive();
    await click('[data-wardrobe-item="rook-set-06"]');
    await acceptAndEquip();
    const equippedSet = await confirm();
    assert.deepEqual(equippedSet.rookWardrobe.dyes["rook-medieval:armband-06-left"], { metal: armDye });
    await open("bracers");
    await click('[data-wardrobe-item="rook-empty:rightArm"]');
    await acceptAndEquip();
    assert.equal((await confirm()).rookWardrobe.slots.rightArm, undefined);
    await open("bracers");
    await archive();
    await click('[data-wardrobe-item="rook-medieval:armband-06-right"]');
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.equal(current().rookWardrobe.slots.rightArm, undefined, "Discard restores a deliberately empty slot");
    await open("outfits");
    await click('[data-wardrobe-item="dorian-original-06"]');
    assert.equal(current().rookWardrobe, undefined, "whole outfits clear the explicit layer override");
    await open("outfits", "overwear");
    await click('[data-wardrobe-item="dorian-original-01:coat"]');
    assert.equal(document.querySelector("[data-rook-layer-note]").textContent, "Long coat over collared shirt and tie.");
    await acceptAndEquip();
    const paired = await confirm();
    assert.equal(paired.rookWardrobe.slots.top, "dorian-original-06:shirt");
    assert.equal(paired.rookWardrobe.slots.tie, "dorian-original-06:collar");
    assert.equal(paired.rookWardrobe.slots.outer, "dorian-original-01:coat");
    await open("outfits", "overwear");
    await click('[data-wardrobe-item="rook-empty:outer"]');
    assert.equal(current().rookWardrobe.slots.outer, undefined);
    assert.equal(current().rookWardrobe.slots.top, paired.rookWardrobe.slots.top);
    await click('.dressing-details [data-discard-outfit-preview]');
    assert.deepEqual(current().rookWardrobe, paired.rookWardrobe);
  } finally {
    if (root) await act(async () => root.unmount());
    client?.setSocialConnection(null);
    await vite?.close();
    dom.window.close();
    for (const [key, original] of originals) {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    }
  }
});
