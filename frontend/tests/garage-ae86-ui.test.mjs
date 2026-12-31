import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import donors from "../scripts/staging-ae86-parts.json" with { type:"json" };

test("AE86 previews independent Pandem and Mesa parts, waits for the right models and saves only on Apply", async () => {
  const { window } = new JSDOM("<main></main>", { url:"http://localhost/", pretendToBeVisual:true });
  const original = new Map();
  let server, root;
  try {
    const globals = { window, IS_REACT_ACT_ENVIRONMENT:true };
    for (const key of ["document","navigator","HTMLElement","HTMLSelectElement","Event","CustomEvent",
      "localStorage","requestAnimationFrame","cancelAnimationFrame"]) globals[key] = window[key];
    for (const [key, value] of Object.entries(globals)) {
      original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, writable:true, configurable:true });
    }
    const { createRoot } = await import("react-dom/client");
    window.HTMLElement.prototype.scrollIntoView = () => {};
    const paths = Object.fromEntries(donors.map(row => [row.url, true]));
    paths["/models/vehicles/land/sports-cars/ae86/model.glb"] = true;
    server = await createServer({ appType:"custom", logLevel:"error", cacheDir:"node_modules/.vite-ae86-kit",
      define:{ __STAGING_ASSET_RELEASE__:JSON.stringify({ id:"fixture", paths }) },
      optimizeDeps:{ noDiscovery:true, include:[] }, server:{ middlewareMode:true, hmr:false, ws:false, watch:null } });
    const load = path => server.ssrLoadModule("/src/" + path);
    const { useAe86Status } = await load("vehicles/ae86Installed.ts");
    const { useVehicleBrowsePreview:preview } = await load("game/preview/vehicleBrowsePreviewStore.ts");
    const client = await load("net/socialClient.ts");
    const requests = [];
    client.setSocialConnection({ readyState:1, send:body => {
      const request = JSON.parse(body);
      requests.push(request);
      queueMicrotask(() => client.receiveSocialResult({ request_id:request.request_id, ok:true, data:{} }));
    } });
    const { useSocialStore } = await load("store/social/socialStore.ts");
    const { initialWheels } = await load("game/heroes/wheelStudio.ts");
    const saved = { body:"#1456d9", hoodColor:"#222222", hoodShell:"cowl", hoodVents:"louvers",
      finish:"satin", wheels:initialWheels("ae86") };
    const progression = { default_hero:"ae86", hero_loadouts:{ ae86:saved }, owned:["factory"], tier:"BRONZE",
      prestige:0, level:1, xp:0, required_xp:100, credits:0 };
    useSocialStore.setState({ view:{ profile:{ id:"alice", name:"Alice", progression },
      alpha:{ skins:[] }, worlds:[{ id:"local", staging_marina:true }] } });
    const { useHeroLoadouts:cache } = await load("vehicles/cosmetics/heroLoadouts.ts");
    cache.getState().adopt("alice", "ae86", progression.hero_loadouts);
    const { useUIStore } = await load("store/menus/uiStore.ts");
    useUIStore.setState({ screen:"heroes", overlay:null, isModeLoading:false });
    const { HeroLoadoutSync, HeroWorkshop } = await load("game/heroes/HeroWorkshop.tsx");
    const get = selector => document.querySelector(selector);
    root = createRoot(get("main"));
    await act(async () => root.render(h("div", null, h(HeroLoadoutSync), h(HeroWorkshop))));
    const click = selector => act(async () => {
      const button = get(selector);
      assert.ok(button && !button.disabled && button.getAttribute("aria-disabled") !== "true" && !button.closest("[hidden]"),
        "Expected an active button for " + selector);
      button.click();
    });
    const status = value => act(async () => useAe86Status.setState(value));
    const saves = () => requests.filter(row => row.appearance);
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    const draft = () => cache.getState().draft.appearance;
    const layer = async id => {
      const active=get("[data-kit-back]")?.dataset.kitBack;
      if (active===id) return;
      if (active) {
        await click("[data-look-back]");
        assert.equal(document.activeElement.dataset.kitLayer,active);
      }
      if (id) await click('[data-kit-layer="'+id+'"]');
    };
    const preset = id => click('[data-ae86-preset="' + id + '"]');
    const part = id => click('[data-ae86-part="' + id + '"]');
    const apply = ".look-commit [role=button]:last-child";
    const discard = ".look-commit [role=button]:first-child";
    const blocked = () => assert.equal(get(apply).getAttribute("aria-disabled"), "true");
    const selectedPreset = () => get('[data-ae86-preset][aria-pressed="true"]')?.dataset.ae86Preset;
    const kitText = () => get('[data-editor="kits"]').textContent;
    const baseline = cache.getState().loadouts.ae86;
    const pandem = { wing:"pandem", arches:"pandem", skirts:"pandem" };
    const mesa = { fogs:"mesa", hood:"mesa" };
    const mixed = { ...pandem, ...mesa };
    await click('[data-hero="ae86"]');
    await click("#vehicle-studio-tab-paint, #vehicle-appearance-tab-paint");
    await click('[data-look="color"]');
    assert.equal(get("[data-ae86-paint]"), null);
    await click('[data-look="editions"]');
    assert.equal(document.querySelectorAll("[data-ae86-paint]").length, 3);
    await click('[data-ae86-paint="review-trueno-ae86-project-d"]');
    assert.deepEqual(draft(), { ...baseline, body:"#e7e6df" });
    await click(discard);
    await click("[data-look-back]");
    assert.equal(document.activeElement.dataset.look, "editions");
    await click("[data-look-back]");
    await click('[data-look="kits"]');
    assert.match(kitText(), /AE86 parts/i);
    await layer("ae86");
    assert.equal(document.querySelectorAll("[data-ae86-preset]").length, 4);
    assert.equal(get("[data-ae86-part]"),null);
    assert.equal(selectedPreset(), "factory");
    blocked();
    await preset("pandem");
    assert.deepEqual(draft(), { ...baseline, ae86_parts:pandem });
    assert.equal(selectedPreset(), "pandem");
    await layer(null);
    assert.match(kitText(), /Hood vents/);
    await layer("ae86");
    assert.match(get("[data-ae86-pending]").textContent, /fitting/i);
    blocked();
    await status(2);
    blocked();
    await status(1);
    assert.notEqual(get(apply).getAttribute("aria-disabled"), "true");
    await preset("mesa");
    assert.deepEqual(draft(), { ...baseline, ae86_parts:mesa });
    assert.equal(selectedPreset(), "mesa");
    await layer(null);
    assert.doesNotMatch(kitText(), /Hood vents/);
    await layer("ae86");
    blocked();
    await status(2);
    assert.notEqual(get(apply).getAttribute("aria-disabled"), "true");
    await preset("mixed");
    assert.deepEqual(draft(), { ...baseline, ae86_parts:mixed });
    blocked();
    await status(-1);
    blocked();
    assert.match(get("[data-ae86-pending]").textContent, /unavailable/i);
    await click(discard);
    assert.deepEqual(draft(), baseline);
    blocked();

    // The individual switches change only their own slot. Undoing all five
    // edits must return to a clean state even when the order differs.
    await status(3);
    await layer("aeParts");
    assert.equal(document.querySelectorAll("[data-ae86-part]").length,5);
    const chosen = {};
    for (const [slot, donor] of Object.entries(mixed)) {
      await part(slot);
      chosen[slot] = donor;
      assert.deepEqual(draft(), { ...baseline, ae86_parts:chosen });
    }
    await layer("ae86");
    assert.equal(selectedPreset(), "mixed");
    await layer("aeParts");
    for (const slot of ["arches", "hood", "wing", "skirts", "fogs"]) {
      await part(slot);
      delete chosen[slot];
      assert.deepEqual(draft(), { ...baseline, ae86_parts:chosen });
    }
    blocked();
    await layer("ae86");
    await preset("mixed");
    await layer("aeParts");
    await part("arches");
    await part("fogs");
    const custom = { wing:"pandem", skirts:"pandem", hood:"mesa" };
    assert.deepEqual(draft(), { ...baseline, ae86_parts:custom });
    await layer("ae86");
    assert.equal(selectedPreset(), undefined);
    await status(1);
    blocked();
    await status(3);
    await settle();
    assert.equal(saves().length, 0);
    assert.equal(preview.getState().fleetVehicle, null);
    await layer('presets');
    const name = get('[aria-label="Preset name"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(name,"Mesa sprint");
      name.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await click("[data-save-preset]");
    assert.equal(saves().length,0,"saving a preset never changes the active loadout");
    await click(discard);
    assert.deepEqual(draft(),baseline);
    await click('[data-load-preset="Mesa sprint"]');
    assert.deepEqual(draft(),{ ...baseline, ae86_parts:custom });
    await click(apply);
    await settle();
    assert.equal(saves().length, 1);
    assert.equal(saves()[0].hero, "ae86");
    assert.equal(saves()[0].make_default, false);
    assert.deepEqual(saves()[0].appearance.ae86_parts, custom);
    assert.deepEqual(cache.getState().loadouts.ae86, { ...baseline, ae86_parts:custom });

    await layer(null);
    await click("[data-look-back]");
    await click('[data-look="kits"]');
    await layer("ae86");
    await preset("factory");
    assert.deepEqual(draft(), baseline);
    await layer(null);
    assert.match(kitText(), /Hood vents/);
    await layer("ae86");
    await click(discard);
    assert.deepEqual(draft(), { ...baseline, ae86_parts:custom });
    // Restoring the factory body cannot require either donor to load.
    await status(-1);
    await preset("factory");
    await click(apply);
    await settle();
    assert.equal(saves().length, 2);
    assert.ok(!("ae86_parts" in saves()[1].appearance));
    assert.deepEqual(cache.getState().loadouts.ae86, baseline);
    assert.equal(preview.getState().fleetVehicle, null);
    await status(3);
    await layer(null);
    await click("[data-look-back]");
    await click('[data-look="color"]');
    await click('[data-look="editions"]');
    await click('[data-ae86-paint="review-trueno-ae86-1985"]');
    const burgundy = draft();
    await click(apply);
    await click("[data-look-back]");
    await click("[data-look-back]");
    await click('[data-look="kits"]');
    await layer('presets');
    await click('[data-preset-parts="Mesa sprint"]');
    assert.deepEqual(draft(),{...burgundy,ae86_parts:custom},"parts-only preserves the current paint and wheels");
    await click('[data-load-preset="Mesa sprint"]');
    assert.deepEqual(draft(),{...baseline,ae86_parts:custom},"a full preset restores the saved appearance");
    await click(discard);
    assert.deepEqual(draft(),burgundy);
    await click('[aria-label="Remove Mesa sprint"]');
    await click('[aria-label="Saved presets"] .build-entry:last-child button:last-child');
    assert.equal(get("[data-load-preset]"),null);
    assert.ok(requests.every(row => row.action !== "staging_fleet_select" && row.type !== "staging_fleet_select"));
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
