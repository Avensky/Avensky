import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

import { approvedPrivateAssets } from '../scripts/staging-release.mjs';
import { rosterPortraitPath } from '../src/game/preview/vehiclePortraitFrame.ts';
import pins from '../scripts/staging-road-portraits.json' with {type:'json'};

test('all initial factory frames are individual, registered release objects', () => {
  const active = pins.filter(p => p.url.startsWith('/textures/vehicles/portraits/'));
  const assets = approvedPrivateAssets();
  assert.ok(active.length >= 120);
  assert.equal(new Set(active.map(p => p.url)).size,active.length);
  for (const {url,size,sha256} of active) {
    assert.match(url,/^\/textures\/vehicles\/portraits\/[a-z0-9-]+\.webp$/);
    assert.deepEqual(assets[url],{size,sha256});
  }
  for (const id of ['brz','mechanic','logistics','review-vito-ambulance','review-shvan-92',
    'review-f150-raptor-crew','review-miata-mx5-base','review-miata-mx5-mx5','stage-rescue-helicopter'])
    assert.ok(assets[rosterPortraitPath(id)],id);
});

test("garage cards use the selection's release, reject stale paint and never substitute a sketch or atlas", async t => {
  const truck = "review-tactical-44", ambulance = "stage-silverado-ambulance";
  const ids = ["mechanic", "logistics", "brz", truck, ambulance];
  const path = id => `/textures/vehicles/portraits/${id}.webp`;
  const paths = Object.fromEntries([
    ...ids.map(path), "/textures/vehicles/workshop-trucks.webp", "/textures/vehicles/normalized-portraits.webp",
  ].map(url => [url, true]));
  const server = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "pinned", paths }) },
  });
  t.after(() => server.close());
  const load = path => server.ssrLoadModule("/src/" + path);
  const { HeroPortrait } = await load("game/alpha/HeroPortrait.tsx");
  const { FleetPortrait } = await load("game/heroes/FleetProfile.tsx");
  const { usePatrolPortrait } = await load("game/preview/patrolPortraitStore.ts");
  const { useTrialPortraitKey } = await load("vehicles/cosmetics/useTrialPaint.ts");
  const { stagingTestVehicle } = await load("vehicles/stagingTestVehicles.ts");
  const { window } = new JSDOM("<main></main>", { url: "http://localhost/", pretendToBeVisual: true });
  const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
  for (const key of ["document", "navigator", "HTMLElement", "Event", "CustomEvent", "localStorage"]) globals[key] = window[key];
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main"));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  });

  const render = node => act(async () => root.render(node));
  const image = () => document.querySelector("img");
  const failImage = () => act(async () => image().dispatchEvent(new window.Event("error")));
  function factory(id) {
    assert.equal(image().dataset.rosterPortrait, id);
    assert.equal(image().getAttribute("src"), "/__staging-assets/pinned" + path(id));
    assert.deepEqual([image().width, image().height], [512, 300]);
    assert.equal(document.querySelectorAll("img").length, 1);
    assert.equal(document.querySelector("svg,canvas"), null);
  }
  for (const [input, selection] of [["brz", "brz"], ["fortuner", "mechanic"], ["logistics", "logistics"], ["landcruiser", "logistics"]]) {
    await render(h(HeroPortrait, { hero: input, cacheOnly: true }));
    factory(selection);
  }
  function FleetCard({id}) {
    return h("div", { "data-style-key": useTrialPortraitKey(id) }, h(FleetPortrait, { craft: stagingTestVehicle(id) }));
  }
  await render(h(FleetCard, {id: truck}));
  factory(truck);
  const key = document.querySelector("[data-style-key]").dataset.styleKey;
  const capture = "data:image/webp;base64,custom";
  const install = style => act(async () => usePatrolPortrait.setState({
    keys: { [truck]: style }, fleet: { [truck]: capture },
  }));
  await install("obsolete");
  factory(truck);
  await install(key);
  assert.equal(image().getAttribute("src"), capture);
  assert.equal(image().dataset.rosterPortrait, undefined);
  await failImage();
  factory(truck);
  await failImage();
  assert.equal(document.querySelector("img,svg,canvas"), null);
  assert.equal(document.querySelector("main").textContent, "", "missing art does not change a surrounding button label");
  assert.ok(document.querySelector("[data-portrait-placeholder]"));
  await render(h(FleetCard, {id: ambulance}));
  factory(ambulance);
  await render(h(FleetCard, {id: "review-tacoma-single-cab"}));
  assert.equal(document.querySelector("img,svg,canvas"), null, "missing release never borrows an atlas slot");
  await render(h(HeroPortrait, { hero: "tank", cacheOnly: true }));
  assert.equal(document.querySelector("img,svg,canvas"), null, "missing release never shows old editor art");
});
