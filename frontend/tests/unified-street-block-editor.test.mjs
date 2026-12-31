import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

test("Build and Scene Kits share the street controls, site preview, saved recipe and undo history", async () => {
  const dom = new JSDOM('<div id="root"></div>', {url: "http://localhost/", pretendToBeVisual: true});
  const win = dom.window;
  const globals = {
    window: win, document: win.document, navigator: win.navigator, HTMLElement: win.HTMLElement,
    HTMLInputElement: win.HTMLInputElement, Element: win.Element, Event: win.Event, CustomEvent: win.CustomEvent,
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    requestAnimationFrame: win.requestAnimationFrame.bind(win), cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
    localStorage: win.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, {value, writable: true, configurable: true});
  win.HTMLCanvasElement.prototype.getContext = () => null;
  win.HTMLElement.prototype.scrollIntoView = () => {};
  let root, vite;
  try {
    const {createRoot} = await import("react-dom/client");
    vite = await createServer({root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
      esbuild: {jsx: "automatic"}, optimizeDeps: {noDiscovery: true},
      plugins: [{name: "strip-test-css", enforce: "pre", load: id => id.endsWith(".css") ? "" : undefined}],
      appType: "custom", logLevel: "error", server: {middlewareMode: true, hmr: false, ws: false}});
    const load = file => vite.ssrLoadModule("/src/worldBuilder/" + file);
    const {emptyLayout} = await load("document/layoutDocument.ts");
    const {useLayoutStore: store} = await load("state/layoutStore.ts");
    const {useValleyPreview} = await load("state/excavationPreview.ts");
    const {buildStreetBlock, streetPresets} = await load("generation/streetBlock.ts");
    const {LayeredWorldEditor} = await load("panels/LayeredWorldEditor.tsx");
    const base = emptyLayout("binational_practice");
    store.setState({doc: base, saved: base, past: [], future: [], cursor: [10, 3, 5], placementYaw: 30});
    const key = "avensky.street-block.v1";
    localStorage.setItem(key, '{"lanes":42}');
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(LayeredWorldEditor, {planOnly: true})));
    const button = name => [...document.querySelectorAll('[role="button"], [role="tab"], button')]
      .find(b => (b.getAttribute("aria-label") ?? b.textContent.trim()) === name);
    const click = async name => {
      const b = button(name);
      assert.ok(b, "Missing button " + name);
      await act(async () => b.click());
    };
    const field = name => [...document.querySelectorAll(".ww-scene-kit label")]
      .find(label => label.firstChild?.textContent.trim() === name)?.querySelector("select, input");
    const change = async (name, value) => {
      const el = field(name);
      assert.ok(el && !el.disabled, "Unavailable field " + name);
      await act(async () => {
        if (el.tagName === "INPUT") {
          Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value").set.call(el, value);
          el.dispatchEvent(new Event("input", {bubbles: true}));
        } else {
          el.value = value;
          el.dispatchEvent(new Event("change", {bubbles: true}));
        }
      });
    };
    const recipe = () => JSON.parse(document.querySelector(".ww-street-controls textarea").value);
    const preview = () => useValleyPreview.getState().preview;

    await click("Build");
    await click("Streets & blocks");
    assert.equal(field("Scene").value, "street-block");
    assert.deepEqual(recipe(), streetPresets[0].recipe);

    // Directional descriptions update the editable recipe and its placement together.
    const description = "2 eastbound and 3 westbound, T left, signals, bike lanes, no parking, driveway right 6.5 m";
    await change("Describe a street", description);
    assert.deepEqual(recipe(), streetPresets[0].recipe);
    await click("Apply description");
    const described = {lanes: {forward: 2, backward: 3}, left: "none", right: "none", bikes: true,
      blocks: 2, length: 90, join: "tee-left", control: "signal", reserve: "driveway",
      driveway: {side: "right", width: 6.5, offset: 0}};
    assert.deepEqual(recipe(), described);
    assert.equal(field("Rotation (°)").value, "90");
    assert.equal(field("Forward · E").value, "2");
    assert.equal(field("Backward · W").value, "3");
    assert.equal(field("Driveway side").value, "right");
    assert.equal(field("Driveway block").value, "all");

    await change("Describe a street", "3 lanes, T left");
    await click("Apply description");
    assert.match(document.querySelector('.ww-scene-kit [role="alert"]').textContent, /direction/i);
    assert.deepEqual(recipe(), described);
    assert.deepEqual(JSON.parse(localStorage.getItem(key)), described);
    assert.equal(field("Rotation (°)").value, "90");
    await change("Describe a street", description);
    await click("Apply description");
    assert.equal(document.querySelector('.ww-scene-kit [role="alert"]'), null);

    // A lot can open directly onto an unparked street, on just one block.
    await change("Midblock gap", "none");
    assert.equal(recipe().driveway, undefined);
    assert.equal(field("Driveway side"), undefined);
    await change("Midblock gap", "driveway");
    await change("Driveway side", "left");
    await change("Driveway block", "2");
    await change("Width (m)", "5.5");
    await change("Offset (m)", "8");
    assert.deepEqual(recipe().driveway, {side: "left", block: 2, width: 5.5, offset: 8});
    await click("Preview on plan");
    assert.equal(preview().yaw, 90);
    const exits = preview().addedPieces.filter(p => p.terrain?.traffic === "apron");
    assert.equal(exits.length, 1);
    const second = preview().addedPieces.find(p => p.name === "Street block 2");
    assert.ok(Math.abs(exits[0].position[0] - second.position[0] - 8) < .001);
    assert.equal(store.getState().doc, base);
    await click("Adjust placement");
    await change("Midblock gap", "none");
    assert.equal(recipe().driveway, undefined);
    await change("Rotation (°)", "30");

    await change("Street preset", "1");
    assert.deepEqual(recipe(), streetPresets[1].recipe);
    await click("8 lanes");
    assert.equal(recipe().lanes, 8);
    await click("4 lanes");
    await change("Left parking", "parallel");
    await change("Right parking", "diagonal");
    await change("Bike lanes", "both");
    await change("Midblock gap", "bus");
    await change("Blocks", "1");
    assert.ok(field("Between blocks").disabled && field("Traffic control").disabled);
    await change("Blocks", "2");
    await change("Between blocks", "tee-left");
    await change("Traffic control", "minor-stop");
    await change("Block length (m)", "92");
    const custom = {lanes: 4, left: "parallel", right: "diagonal", bikes: true, reserve: "bus",
      blocks: 2, join: "tee-left", control: "minor-stop", length: 92};
    assert.deepEqual(recipe(), custom);
    const template = buildStreetBlock(custom);
    assert.ok(template.spaces > 0);
    const dimensions = document.querySelector('[aria-label="Street dimensions"]').textContent;
    assert.ok(dimensions.includes(template.spaces + " parking spaces"));
    assert.ok(dimensions.includes(+template.width.toFixed(2) + " m wide"));
    assert.ok(dimensions.includes(+template.length.toFixed(2) + " m total"));

    // An incomplete edit never shows the previous footprint or replaces the last good recipe.
    await change("Block length (m)", "");
    assert.ok(document.querySelector('.ww-scene-kit [role="alert"]'));
    assert.equal(document.querySelector(".ww-scene-kit canvas"), null);
    await click("Preview on plan");
    assert.equal(preview(), null);
    assert.deepEqual(JSON.parse(localStorage.getItem(key)), custom);
    await click("Build");
    await click("Scene Kits");
    assert.ok(document.querySelector('optgroup[label="Street junctions"] option[value="street-block"]'));
    await change("Scene", "street-block");
    assert.deepEqual(recipe(), custom);
    await click("Pick on plan");
    await act(async () => {
      win.dispatchEvent(new CustomEvent("avenlab:pick-scene-site", {detail: [43, 27], cancelable: true}));
    });
    await click("Preview on plan");
    assert.deepEqual(preview().origin, [43, 3, 27]);
    assert.equal(preview().yaw, 30);
    assert.equal(preview().addedPieces.length, template.objects.length);
    assert.ok(field("Scene").disabled);
    assert.equal(field("Street preset"), undefined);
    assert.equal(store.getState().doc, base);
    await click("Adjust placement");
    assert.equal(preview(), null);
    await change("Between blocks", "cross");
    await change("Traffic control", "signal");
    await click("Preview on plan");
    const committed = preview().doc;
    await click("Place street");
    assert.deepEqual(store.getState().doc, committed);
    assert.equal(store.getState().past.length, 1);
    assert.equal(preview(), null);
    await click("Undo");
    assert.deepEqual(store.getState().doc, base);

    await click("Build");
    await click("Streets & blocks");
    assert.deepEqual(recipe(), {...custom, join: "cross", control: "signal"});
    await click("Preview on plan");
    await act(async () => store.setState({doc: {...base}}));
    assert.equal(preview(), null);
    assert.equal(button("Place street"), undefined);
    assert.match(document.querySelector('.ww-scene-kit [role="alert"]').textContent, /map changed/i);
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    win.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
