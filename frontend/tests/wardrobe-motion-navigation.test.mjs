import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";

async function workshopFixture() {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const originals = new Map();
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  };
  for (const [key, value] of Object.entries(globals)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  document.hasFocus = () => true;
  HTMLElement.prototype.scrollIntoView = () => {};
  const vite = await createServer({
    define: { __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(["top-01"]), __FITTED_HAIR_IDS__: JSON.stringify(["Mia_01", "Space_Buns"]) },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const load = path => vite.ssrLoadModule("/src/" + path);
  await load("game/characters/CharacterPage.tsx");
  const { HeroWorkshop } = await load("game/heroes/HeroWorkshop.tsx");
  const { useUIStore: ui } = await load("store/menus/uiStore.ts");
  const { useSocialStore: social, selectEquippedCharacter } = await load("store/social/socialStore.ts");
  const { useCharacterPreviewStore: preview } = await load("game/characters/characterPreviewStore.ts");
  const { writeLocalOutfit } = await load("game/characters/localOutfits.ts");
  const { routeMenuAction } = await load("controls/inputRouting.ts");
  const client = await load("net/socialClient.ts");
  const requests = [];
  let cosmeticsRevision = 1;
  client.setSocialConnection({ readyState: WebSocket.OPEN, send: value => requests.push(JSON.parse(value)) });
  const equipped = { id: "mara-vega", outfit: "dockwear", appearance: { hair: "Mia_01", personality: "friendly" } };
  social.setState({ view: { profile: { id: "motion-owner", active_character_id: "motion-career", name: "Ava",
    characters: [{ id: "motion-career", name: "Ava", appearance: equipped }],
    progression: { character: equipped, cosmetics_revision: 1, cash: 50 },
  } } });
  writeLocalOutfit("Fitting rehearsal", { ...equipped, garments: { top: "top-01" } });
  ui.getState().setScreen("heroes", "wardrobe");
  const previews = [], views = [];
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("#root"));
  await act(async () => root.render(h(HeroWorkshop, {
    onCharacterPreviewChange: choice => previews.push(choice), onCharacterViewChange: tab => views.push(tab),
  })));
  const find = selector => {
    const element = document.querySelector(selector);
    assert(element, "Expected " + selector);
    return element;
  };
  const click = selector => act(async () => find(selector).click());
  const tab = name => click("#character-editor-tab-" + name);
  const back = () => act(async () => routeMenuAction("back"));
  const choose = (selector, value) => act(async () => {
    const select = find(selector);
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  return { find, click, tab, back, choose, preview, previews, views, requests, equipped, ui, social, selectEquippedCharacter, load,
    async acknowledge(request, receipt = {}) {
      await act(async () => client.receiveSocialResult({ request_id: request.request_id, ok: true,
        data: { character: request.character, cosmetics_revision: ++cosmeticsRevision, ...receipt } }));
    },
    async close() {
      await act(async () => root.unmount());
      client.setSocialConnection(null);
      await vite.close();
      dom.window.close();
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    },
  };
}

test("Wardrobe Settings retains motion playback, library position, trial and one-layer Back", async () => {
  const f = await workshopFixture();
  try {
    assert.deepEqual([...document.querySelectorAll('[aria-label="Wardrobe sections"] [role="tab"]')].map(tab => tab.textContent.trim()),
      ["Apparel", "Body", "Emotes", "Poses", "Accessories", "Settings"]);
    await f.click("[data-apparel-entry=outfits]");
    await f.click("[data-category=saved]");
    await f.click('[aria-label="Fitting rehearsal"]');
    const trial = f.previews.at(-1);
    assert.deepEqual(trial.garments, { top: "top-01" });
    const origin = f.find('[data-dressing-section="apparel"]');
    await f.tab("emotes");
    assert.equal(f.previews.at(-1), trial, "entering Emotes does not replace the fitted actor choice");
    assert(origin.closest("[hidden]"), "the origin inspector remains mounted while only motion controls are visible");
    let search = f.find('.character-emote-search input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(search, "wave");
      search.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    let list = f.find(".character-emotes");
    list.scrollTop = 80;
    let card = f.find("[data-emote-id]");
    const id = card.dataset.emoteId;
    await act(async () => card.click());
    assert.equal(f.preview.getState().emote.id, id);
    assert(f.find(".character-emotes") === list, "testing another motion keeps the library visible");
    await f.click("[data-emote-details]");
    assert.equal(f.find('.fit-review-toggle').getAttribute("aria-expanded"), "false", "review starts collapsed");
    await f.back();
    assert.equal(document.activeElement.dataset.emoteId, id);
    assert.equal(f.find(".character-emotes").scrollTop, 80);
    list = f.find(".character-emotes");
    card = document.activeElement;
    search = f.find('.character-emote-search input');
    assert.equal(document.querySelector('[aria-label="Hand spacing"]'), null, "Hands leaves the motion tiles their full inspector space");
    const request = f.preview.getState().emote;
    const { useFittingTurnStore: turns } = await f.load("game/characters/fittingControlsStore.ts");
    await act(async () => {
      f.preview.setState({ playbackPaused: true, loopEmote: true, camera: "Hands", zoom: 1.2 });
      turns.setState({ characterYaw: .35, garageYaw: .7 });
      card.focus();
    });
    const focusRevision = f.preview.getState().focusRevision;
    await f.tab("settings");
    assert.equal(f.preview.getState().emote, request, "opening Settings does not replace the selected motion request");
    assert.equal(f.views.at(-1), "emotes", "Settings preserves the live scene's motion context");
    assert.equal(f.preview.getState().playbackPaused, true);
    assert.equal(f.preview.getState().loopEmote, true);
    assert.equal(f.preview.getState().camera, "Hands");
    assert.equal(f.preview.getState().zoom, 1.2);
    assert.equal(f.preview.getState().focusRevision, focusRevision, "Settings does not reframe the actor");
    assert.equal(turns.getState().characterYaw, .35);
    assert.equal(turns.getState().garageYaw, .7);
    assert(f.find(".character-emotes") === list, "the motion library remains mounted");
    assert(list.closest("[hidden]"), "the retained motion library is hidden while changing settings");
    assert(!f.find('[aria-label="Hand spacing"]').closest("[hidden],[inert]"));
    assert.equal(f.previews.at(-1), trial);
    await f.back();
    assert.equal(f.find("#character-editor-tab-emotes").getAttribute("aria-selected"), "true");
    assert.equal(f.preview.getState().emote, request);
    assert.equal(f.preview.getState().playbackPaused, true);
    assert(document.activeElement === card, "Settings Back restores the motion control that opened the detour");
    assert(f.find('.character-emote-search input') === search, 'the motion search remains mounted');
    assert.equal(search.value, "wave");
    assert(f.find(".character-emotes") === list, "the motion library remains mounted");
    assert.equal(list.scrollTop, 80);
    assert.equal(document.querySelector('[aria-label="Hand spacing"]'), null);
    await f.tab("poses");
    assert.equal(f.preview.getState().emote, null, "switching between motion libraries still resets the selected motion");
    await f.click('[data-pose-id="pose-attentive"]');
    assert.equal(f.preview.getState().emote.id, "pose-attentive");
    await act(async () => [...document.querySelectorAll('[aria-label="Poses"] button')].find(button => button.textContent === "Sequence").click());
    await f.choose('[aria-label="End pose"]', "pose-greeting");
    const endPose = f.find('[aria-label="End pose"]');
    const poseRequest = f.preview.getState().emote;
    await act(async () => { f.preview.setState({ playbackPaused: true }); endPose.focus(); });
    await f.tab("settings");
    assert.equal(f.views.at(-1), "poses");
    await f.back();
    assert.equal(f.find("#character-editor-tab-poses").getAttribute("aria-selected"), "true", "Settings Back returns to Poses before handling Sequence");
    assert.equal(f.preview.getState().emote, poseRequest);
    assert.equal(f.preview.getState().playbackPaused, true);
    assert(f.find('[aria-label="End pose"]') === endPose, 'the sequence controls remain mounted');
    assert(document.activeElement === endPose, "Settings Back restores the sequence control");
    assert(!endPose.closest("[hidden]"), "the Settings detour does not dismiss the underlying sequence editor");
    await f.tab("emotes");
    await f.tab("poses");
    assert.equal(f.find('[aria-label="Start pose"]').value, "pose-attentive");
    assert.equal(f.find('[aria-label="End pose"]').value, "pose-greeting");
    await f.back();
    assert.equal(f.find("#character-editor-tab-poses").getAttribute("aria-selected"), "true", "Back first closes Sequence");
    assert.equal(document.activeElement.textContent, "Sequence");
    await f.back();
    assert.equal(f.find("#character-editor-tab-appearance").getAttribute("aria-selected"), "true");
    assert(f.find('[data-dressing-section="apparel"]') === origin, "the originating apparel inspector remains mounted");
    assert(!origin.closest("[hidden]"));
    assert.equal(f.previews.at(-1), trial);
    assert.deepEqual(f.selectEquippedCharacter(f.social.getState()), f.equipped);
    assert.equal(f.requests.length, 0, "motion selection, pose changes and Back never equip a trial");
  } finally { await f.close(); }
});

test("saved outfits disclose a haircut only when the saved cut differs", async () => {
  const f = await workshopFixture();
  try {
    const { writeLocalOutfit } = await f.load("game/characters/localOutfits.ts");
    writeLocalOutfit("Evening", { ...f.equipped, appearance: { ...f.equipped.appearance, hair: "Space_Buns" } });
    await f.click("[data-apparel-entry=outfits]");
    await f.click("[data-category=saved]");
    await f.click('[aria-label="Fitting rehearsal"]');
    assert.equal(f.find(".saved-outfit-wear").textContent, "Wear outfit");
    await f.click('[aria-label="Evening"]');
    assert.equal(f.requests.length, 0);
    assert.equal(f.find(".saved-outfit-wear").textContent, "Wear + haircut · 50 AVB");
    await f.click(".saved-outfit-wear");
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].action, "character_haircut");
    await f.acknowledge(f.requests[0], { cash: 0 });
    assert.equal(f.selectEquippedCharacter(f.social.getState()).appearance.hair, "Space_Buns");
    await f.click('[aria-label="Fitting rehearsal"]');
    assert.equal(f.find(".saved-outfit-wear").disabled, true);
  } finally { await f.close(); }
});

test("a staged hairstyle or prop stays separate from animation-fit saves", async t => {
  const f = await workshopFixture();
  try {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await f.tab("body");
    await f.click('[data-body-section="hairstyle"]');
    await f.click('[data-creator-option="Space_Buns"]');
    assert.equal(f.previews.at(-1).appearance.hair, "Space_Buns");
    const body = f.find('[aria-label="Body customization"]');
    const { useFittingTurnStore: turns } = await f.load("game/characters/fittingControlsStore.ts");
    await act(async () => {
      f.preview.setState({ camera: "Hair", zoom: 1.1 });
      turns.setState({ characterYaw: .3, garageYaw: .6 });
      f.find("[data-equip-item]").focus();
    });
    await f.tab("emotes");
    assert.equal(f.previews.at(-1).appearance.hair, "Space_Buns");
    await f.tab("settings");
    assert.equal(f.previews.at(-1).appearance.hair, "Space_Buns");
    await f.click('[data-hand-fit="fitted"]');
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].character.appearance.hair, "Mia_01", "the fit setting cannot commit the staged hairstyle");
    assert.equal(f.requests[0].character.appearance.animation_fit, "fitted");
    await f.acknowledge(f.requests[0]);
    assert.equal(f.previews.at(-1).appearance.hair, "Space_Buns");
    await f.back();
    assert.equal(f.find("#character-editor-tab-emotes").getAttribute("aria-selected"), "true");
    await f.back();
    assert(f.find('[aria-label="Body customization"]') === body, "the originating Body inspector remains mounted");
    assert(!body.closest("[hidden]"));
    assert.equal(f.preview.getState().camera, "Hair", "return restores the retained hair inspector's source framing");
    assert.equal(f.preview.getState().zoom, 1.1);
    assert.equal(turns.getState().characterYaw, .3);
    assert.equal(turns.getState().garageYaw, .6);
    assert(document.activeElement.matches("[data-equip-item]"), "Back returns focus to the originating item action");
    assert.equal(f.find("[data-equip-item]").disabled, false);
    assert.equal(f.find("[data-equip-item]").textContent, "Haircut · 50 AVB");
    await f.click("[data-discard-item-preview]");
    assert.equal(f.previews.at(-1).appearance.hair, "Mia_01");
    await f.tab("accessories");
    await f.click('[data-category="props"]');
    await f.click('[data-wardrobe-item="shop-bag"]');
    assert.equal(f.previews.at(-1).prop, "shop-bag");
    const accessories = f.find('[data-dressing-section="accessories"]');
    await f.tab("emotes");
    await f.tab("settings");
    assert.equal(f.previews.at(-1).prop, "shop-bag");
    await f.click('[data-hand-fit="full"]');
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 2);
    assert.equal(f.requests[1].character.prop, undefined, "the fit setting cannot commit the staged handheld prop");
    await f.acknowledge(f.requests[1]);
    await f.tab("poses");
    assert.equal(f.previews.at(-1).prop, "shop-bag");
    await f.back();
    assert(f.find('[data-dressing-section="accessories"]') === accessories, "the originating Accessories inspector remains mounted");
    assert.equal(f.find("#character-editor-tab-accessories").getAttribute("aria-selected"), "true");
    assert.equal(accessories.closest(".wardrobe-suspended-editor").hidden, false);
    assert(!f.find("[data-equip-item]").closest("[hidden]"), "the original Shop bag detail and its explicit actions are visible");
    assert.equal(f.requests.length, 2);
  } finally { t.mock.timers.reset(); await f.close(); }
});

test("the local emote draft survives visiting Poses and controller Back returns to its library", async () => {
  const f = await workshopFixture();
  try {
    await f.tab("emotes");
    await f.click("[data-emote-filters]");
    await f.click('[data-emote-group="Creator"]');
    await act(async () => {
      const input = f.find('input[name="name"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "Fit check wave");
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    await f.tab("poses");
    await f.tab("emotes");
    assert.equal(f.find('input[name="name"]').value, "Fit check wave");
    await f.back();
    assert.equal(f.find("#character-editor-tab-emotes").getAttribute("aria-selected"), "true");
    assert.equal(document.activeElement.dataset.emoteGroup, "Gestures");
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});

test("Wardrobe Settings saves the shared Hands modes through controller and touch without restarting playback", async t => {
  const f = await workshopFixture();
  try {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { routeMenuAction } = await f.load("controls/inputRouting.ts");
    const { usePreferencesStore: preferences } = await f.load("store/preferences/preferencesStore.ts");
    await f.tab("emotes");
    assert.equal(document.querySelector('[aria-label="Hand spacing"]'), null);
    const request = { id: "pose-attentive" };
    await act(async () => f.preview.setState({ emote: request, playbackPaused: true, loopEmote: true }));
    await f.tab("settings");
    const controls = () => {
      const group = f.find('[aria-label="Hand spacing"]');
      assert(!group.closest("[hidden],[inert]"), "Hands belongs to the visible Settings inspector");
      const buttons = [...group.querySelectorAll("[data-hand-fit]")];
      assert.deepEqual(buttons.map(button => button.textContent), ["Auto", "Close", "Wide"]);
      assert(buttons.every(button => button.closest("[data-controller-row]")?.dataset.controllerColumns === "3"));
      assert.equal(document.querySelector('[aria-label="Animation clothing fit"]'), null, "there is one shared fit control");
      return buttons;
    };
    let buttons = controls();
    assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
    const checkPlayback = () => {
      assert.equal(f.preview.getState().emote, request, "fit edits keep the exact motion request");
      assert.equal(f.preview.getState().playbackPaused, true);
      assert.equal(f.preview.getState().loopEmote, true);
    };
    await act(async () => {
      preferences.getState().update({ inputDevice: "controller" });
      buttons[0].focus();
      routeMenuAction("right");
    });
    assert(document.activeElement === buttons[1], "controller Right reaches Close within the row");
    await act(async () => routeMenuAction("activate"));
    checkPlayback();
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].character.appearance.animation_fit, "fitted");
    await f.acknowledge(f.requests[0]);

    await f.back();
    checkPlayback();
    assert.equal(document.querySelector('[aria-label="Hand spacing"]'), null);
    await f.tab("poses");
    assert.equal(document.querySelector('[aria-label="Hand spacing"]'), null);
    await act(async () => f.preview.setState({ emote: request, playbackPaused: true, loopEmote: true }));
    await f.tab("settings");
    buttons = controls();
    assert.equal(buttons[1].getAttribute("aria-pressed"), "true", "Settings reached from Poses sees the same saved preference");
    await act(async () => {
      preferences.getState().update({ inputDevice: "touch" });
      for (const type of ["pointerdown", "pointerup", "click"]) buttons[2].dispatchEvent(new window.PointerEvent(type, {
        bubbles: true, cancelable: true, pointerType: "touch", pointerId: 8, isPrimary: true, button: 0,
        clientX: 90, clientY: 20, detail: type === "click" ? 1 : 0,
      }));
    });
    checkPlayback();
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 2, "one touch gesture submits one fit change");
    assert.equal(f.requests[1].character.appearance.animation_fit, "full");
    await f.acknowledge(f.requests[1]);
    await f.click('[data-hand-fit="auto"]');
    checkPlayback();
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 3);
    assert.equal(f.requests[2].character.appearance.animation_fit, "auto");
    await f.acknowledge(f.requests[2]);
    await f.back();
    checkPlayback();
    await f.tab("emotes");
    await f.tab("settings");
    buttons = controls();
    assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
    await f.click('[data-hand-fit="auto"]');
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.requests.length, 3, "pressing the active mode does not rebuild or save it again");
    assert.equal(f.selectEquippedCharacter(f.social.getState()).appearance.animation_fit, "auto");
    const { SIT_IN_CHAIR } = await f.load("game/characters/garageInteractions.ts");
    const { GARAGE_LEAN_ID } = await f.load("game/characters/garageLean.ts");
    const { OPEN_BRZ_HOOD } = await f.load("game/characters/brzHoodMotion.ts");
    for (const id of [SIT_IN_CHAIR, GARAGE_LEAN_ID, OPEN_BRZ_HOOD]) {
      await act(async () => f.preview.setState({ emote: { id } }));
      assert(controls().every(button => button.disabled), "contact interactions keep their current rig until stopped");
      assert.match(f.find(".fitting-hands-hint").textContent, /standing pose/);
    }
    await act(async () => f.preview.setState({ emote: { id: "pose-attentive" } }));
    assert(controls().every(button => !button.disabled), "a standing pose can be adjusted while paused");
  } finally { t.mock.timers.reset(); await f.close(); }
});

test("Hands changes on an outfit trial stay in the trial until Equip and returning restores the saved fit", async t => {
  const f = await workshopFixture();
  try {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await f.click("[data-apparel-entry=outfits]");
    await f.click("[data-category=saved]");
    await f.click('[aria-label="Fitting rehearsal"]');
    const original = f.previews.at(-1);
    const equip = f.find("[data-equip-outfit]");
    const clearPreview = f.find('[aria-label="Clear saved outfit preview"]');
    await act(async () => clearPreview.focus());
    await f.tab("settings");
    assert.equal(f.views.at(-1), "appearance", "Settings keeps the original editor's live scene context");
    assert(equip.closest("[hidden]"));
    await f.click('[data-hand-fit="full"]');
    await act(async () => t.mock.timers.tick(350));
    assert.equal(f.previews.at(-1).appearance.animation_fit, "full");
    assert.deepEqual(f.previews.at(-1).garments, original.garments);
    assert.equal(f.previews.at(-1).outfit, original.outfit);
    assert.equal(f.previews.at(-1).appearance.hair, original.appearance.hair);
    assert.deepEqual(f.selectEquippedCharacter(f.social.getState()), f.equipped);
    assert.equal(f.requests.length, 0, "adjusting hands cannot implicitly equip the trial outfit");
    await f.back();
    assert.equal(f.find("#character-editor-tab-appearance").getAttribute("aria-selected"), "true");
    assert(document.activeElement === clearPreview, "Settings Back restores the outfit action without dismissing the hidden preview");
    assert(f.find("[data-equip-outfit]") === equip, "the outfit Equip action remains mounted");
    assert(!equip.closest("[hidden]"), "the originating preview keeps explicit Equip");
    await f.tab("settings");
    await f.tab("poses");
    await f.back();
    assert.equal(f.find("#character-editor-tab-appearance").getAttribute("aria-selected"), "true", "a motion opened from Settings returns to the original wardrobe editor");
    await f.tab("poses");
    await f.tab("settings");
    assert.equal(f.find('[data-hand-fit="full"]').getAttribute("aria-pressed"), "true");
    await f.tab("appearance");
    await f.click('[aria-label="Clear saved outfit preview"]');
    await f.tab("settings");
    assert.equal(f.find('[data-hand-fit="auto"]').getAttribute("aria-pressed"), "true");
    assert.deepEqual(f.previews.at(-1).garments, f.equipped.garments);
    assert.equal(f.requests.length, 0);
  } finally { t.mock.timers.reset(); await f.close(); }
});

test("entering a cockpit from Filters reveals its motions and the first Back exits the cockpit", async () => {
  const f = await workshopFixture();
  try {
    await f.tab("emotes");
    await act(async () => f.preview.setState({ cockpitVehicle: "camaro", cockpitAvailable: true }));
    await f.click("[data-emote-filters]");
    const enter = f.find(".motion-library-filters [data-cockpit-toggle]");
    assert(!enter.closest("[hidden],[inert]"));
    assert.equal(enter.disabled, false);
    await act(async () => enter.click());

    assert.equal(f.preview.getState().insideCar, true);
    const motions = f.find('[aria-label="Driving emotes"]');
    assert(!motions.closest("[hidden],[inert]"), "the closed filter sheet cannot hide cockpit results");
    assert(motions.querySelector("[data-emote-id]"), "a fitted wheel station offers its existing driving motions");
    assert(!f.find('.character-emote-browser > [data-cockpit-toggle]').closest("[hidden],[inert]"));
    await f.tab("settings");
    assert.equal(f.preview.getState().insideCar, true, "Settings does not silently exit a cockpit interaction");
    assert.equal(f.views.at(-1), "emotes", "the live scene retains cockpit fitting context");
    assert([...document.querySelectorAll('[data-hand-fit]')].every(button => button.disabled));
    await f.back();
    assert.equal(f.find("#character-editor-tab-emotes").getAttribute("aria-selected"), "true");
    assert.equal(f.preview.getState().insideCar, true, "Settings Back returns before the emote inspector handles cockpit Back");

    await f.back();
    assert.equal(f.preview.getState().insideCar, false, "Back exits the cockpit rather than dismissing an invisible filter layer");
    assert.equal(f.find("#character-editor-tab-emotes").getAttribute("aria-selected"), "true");
    assert.equal(f.find("[data-emote-filters]").getAttribute("aria-expanded"), "false");
    assert.equal(f.requests.length, 0, "cockpit preview does not save or equip character changes");
  } finally { await f.close(); }
});
