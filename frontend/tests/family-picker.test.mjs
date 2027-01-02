import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";
import catalog from "../scripts/pending-fleet.json" with { type: "json" };
import bajaDetail from "../scripts/staging-baja-detail.json" with { type: "json" };

const standard = "review-model-3-standard-source", realistic = "review-model-3-realistic-graphics";
const rz = "review-gr86-zn8-xeno-rz", wide = "review-gr86-zn8-xeno-wide";
const trueno = "review-trueno-ae86-pandem-v1", specC = "review-wrx-sti-spec-c";
const zx = "review-kawasaki-ninja-zx-6r", custom = "review-kawasaki-ninja-cyberpunk";

test("the in-world picker groups installed builds and launches the exact photographed edition", async t => {
  const installed = [standard, realistic, rz, wide, zx, custom, trueno, specC, "review-wrx-sti-sti", "review-tacoma-baja"];
  const urls = installed.map(id => catalog.find(c => c.id === id).url);
  urls.push(bajaDetail[0].url, ...installed.map(id => `/textures/vehicles/portraits/${id}.webp`));
  const paths = Object.fromEntries(urls.map(url => [url, true]));
  const vite = await createServer({
    configFile: false, appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "picker", paths }) },
    plugins: [{
      name: "capture-fleet-launch", enforce: "pre",
      resolveId(id, importer) {
        if (importer?.endsWith("/StagingFleetPicker.tsx") && id.endsWith("/net/socialClient")) return "\0fleet-launch";
      },
      load(id) {
        if (id === "\0fleet-launch") return "export const requestSocial = (...args) => window.launches.push(args)";
      },
    }],
  });
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/" + path);
  const { StagingFleetPicker } = await load("game/social/StagingFleetPicker.tsx");
  const { useSocialStore } = await load("store/social/socialStore.ts");
  const { useNetworkStore } = await load("store/session/networkStore.ts");
  const { buildLabel, fleetFamilyLabel } = await load("vehicles/fleetFamilies.ts");
  const { window } = new JSDOM("<main></main>", { url: "http://localhost/", pretendToBeVisual: true });
  const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
  for (const key of ["document", "navigator", "HTMLElement", "HTMLSelectElement", "Event",
    "CustomEvent", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) globals[key] = window[key];
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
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
  window.launches = [];
  useSocialStore.setState({ view: { profile: { id: "driver" }, current_world_id: 7,
    worlds: [{ id: 7, regional_flight: true, map: "regional" }] } });
  const open = vehicle_id => act(async () => {
    useNetworkStore.setState({ playerId: "driver", snapshot: { entities: [{ id: "driver", vehicle_id }] } });
    root.render(createElement(StagingFleetPicker, { key: vehicle_id }));
  });
  const vehicle = () => document.querySelector("select");
  const build = () => document.querySelectorAll("select")[1];
  const values = select => [...select.options].map(option => option.value);
  const change = (select, id) => act(async () => {
    select.value = id;
    assert.equal(select.value, id);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const launch = () => [...document.querySelectorAll('[role="button"]')].find(el => el.textContent === "Switch vehicle");
  const portrait = () => document.querySelector(".fleet-portrait img").dataset.rosterPortrait;

  for (const [current, next] of [[realistic, standard], [standard, realistic], [custom, zx], [zx, custom]]) {
    await open(current);
    assert.deepEqual(values(vehicle()).filter(id => [current, next].includes(id)), [current]);
    assert.equal(vehicle().selectedOptions[0].text, fleetFamilyLabel(current) + " (current)");
    assert.equal(build().value, current);
    assert.deepEqual(values(build()).sort(), [current, next].sort());
    assert.equal(build().selectedOptions[0].text, buildLabel(current) + " (current)");
    assert.equal(launch().getAttribute("aria-disabled"), "true");
    assert.equal(portrait(), current);
    await change(build(), next);
    assert.equal(portrait(), next);
    assert.equal(build().selectedOptions[0].text, buildLabel(next));
    assert.equal(launch().getAttribute("aria-disabled"), "false");
    await act(async () => launch().click());
    assert.deepEqual(window.launches.pop(), ["staging_fleet_select", { world_id: 7, vehicle: next }]);
  }

  await open(wide);
  assert.equal(vehicle().value, wide);
  assert.ok(!values(vehicle()).includes(rz));
  assert.deepEqual(values(build()).sort(), [rz, wide].sort());
  assert.ok(!values(vehicle()).includes(specC));
  await change(vehicle(), trueno);
  assert.equal(build(), undefined, "the only installed build needs no extra selector");
  await change(vehicle(), wide);
  assert.equal(build().value, wide);
  await change(build(), rz);
  assert.equal(window.launches.length, 0);
  await act(async () => launch().click());
  assert.deepEqual(window.launches, [["staging_fleet_select", { world_id: 7, vehicle: rz }]]);
});
