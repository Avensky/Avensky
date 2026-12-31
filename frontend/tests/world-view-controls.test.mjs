import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement as h, useRef } from "react";
import { createServer } from "vite";

test("world view controls operate the camera and preserve the authored update", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, entries: [] },
      server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" },
      resolve: { dedupe: ["react", "react-dom"] },
    });
    const { WorldViewControls } = await vite.ssrLoadModule("/src/worldBuilder/components/WorldViewControls.tsx");
    const { adjustWorldViewZoom } = await vite.ssrLoadModule("/src/worldBuilder/components/worldViewInput.ts");
    const { useWorldViewCamera: telemetry, worldViewSnapshot, worldZoomValue } = await vite.ssrLoadModule("/src/worldBuilder/scene/worldViewCamera.ts");
    const { useLayoutStore: layout } = await vite.ssrLoadModule("/src/worldBuilder/state/layoutStore.ts");
    const { useEditorPreferences: preferences } = await vite.ssrLoadModule("/src/worldBuilder/state/editorPreferences.ts");
    const { useWorldEditorNavigation: navigation } = await vite.ssrLoadModule("/src/worldBuilder/state/worldEditorNavigation.ts");
    const { useWorldMenuActions, moveWorldFocus } = await vite.ssrLoadModule("/src/worldBuilder/state/worldMenuActions.ts");
    const { emptyLayout, addPiece } = await vite.ssrLoadModule("/src/worldBuilder/document/layoutDocument.ts");
    const doc = addPiece(emptyLayout("binational_practice"), "wall", [12, 0, 8]);
    layout.setState({ doc, saved: doc, past: [], future: [], selected: doc.objects[0].id, selectedSpawn: null, placing: null,
      view: "3d", camera: "iso", navigation: "orbit", cameraRevision: 0 });
    preferences.setState({ detail: "auto" });
    const scope = navigation.getState().scopeId;
    const commands = [];
    const observe = event => commands.push(event.detail);
    window.addEventListener("avenlab:world-camera", observe);
    let fits = 0, panelToggles = 0, viewToggles = 0;
    const props = { hidden: false, cameraOpen: false, fit: () => { fits++; },
      togglePanel: () => { panelToggles++; }, toggleCamera: () => { viewToggles++; } };
    function RoutedControls(props) {
      const host = useRef(null);
      const keydown = useWorldMenuActions(host, action => {
        if (!adjustWorldViewZoom(action)) moveWorldFocus(host.current, action);
      });
      return h("div", { ref: host, onKeyDown: keydown }, h(WorldViewControls, props));
    }
    root = createRoot(document.getElementById("root"));
    const render = extra => act(async () => root.render(h(RoutedControls, { ...props, ...extra })));
    const by = name => document.querySelector(`[aria-label="${name}"]`);
    const click = async name => {
      const control = by(name); assert.ok(control, "expected control: " + name);
      await act(async () => control.click());
    };
    const change = async (name, value, event = "change") => {
      const control = by(name); assert.ok(control, "expected field: " + name);
      await act(async () => {
        const prototype = control.tagName === "SELECT" ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value").set.call(control, value);
        control.dispatchEvent(new dom.window.Event(event, { bubbles: true }));
      });
    };
    const camera = (zoom = null) => {
      const distance = zoom === null ? 100 : worldZoomValue(zoom, 3, 1800);
      return worldViewSnapshot("3d", distance, 3, 1800, [20, 5, 30], [20, 5 + distance * .6, 30 + distance * .8], distance * 2.4);
    };
    const publish = snapshot => act(async () => telemetry.setState({ view: snapshot }));
    const unchanged = () => {
      assert.equal(layout.getState().doc, doc);
      assert.equal(layout.getState().saved, doc);
      assert.equal(layout.getState().selected, doc.objects[0].id);
      assert.equal(layout.getState().past.length, 0);
      assert.equal(layout.getState().future.length, 0);
      assert.equal(navigation.getState().scopeId, scope);
    };

    await t.test("camera controls wait for the active view and identify what is measured", async () => {
      await publish(null); await render();
      assert.equal(by("World view zoom").disabled, true);
      assert.equal(by("World view scale").disabled, true);
      assert.equal(by("Zoom camera in").getAttribute("aria-disabled"), "true");
      assert.equal(by("World view detail").value, "auto");
      assert.equal(by("Orbit camera left"), null);
      await publish(camera());
      assert.equal(by("World view zoom").disabled, false);
      assert.equal(document.querySelector("output").textContent, "60 m");
      assert.match(document.querySelector("output").getAttribute("aria-label"), /above its focus/);
      assert.deepEqual([...by("World view scale").options].slice(1).map(option => option.textContent), ["Overview", "Area", "Site", "Close"]);
      unchanged();
    });

    await t.test("continuous zoom, scale presets and controller range changes issue camera commands", async () => {
      commands.length = 0;
      await change("World view zoom", "72.5", "input");
      assert.deepEqual(commands.at(-1), { type: "zoom-to", zoom: .725 });
      await act(async () => by("World view zoom").focus());
      assert.equal(adjustWorldViewZoom("right"), true);
      assert.deepEqual(commands.at(-1), { type: "zoom-to", zoom: .75 });
      assert.equal(by("World view zoom").value, "75");
      assert.equal(adjustWorldViewZoom("down"), false);
      await change("World view scale", "street");
      assert.deepEqual(commands.at(-1), { type: "zoom-to", zoom: 1 });
      await click("Zoom camera out"); assert.equal(commands.at(-1), "out");
      await click("Zoom camera in"); assert.equal(commands.at(-1), "in");
      unchanged();
    });

    await t.test("bounded camera telemetry does not pull a held touch slider away from the finger", async () => {
      const slider = by("World view zoom");
      await act(async () => slider.dispatchEvent(new dom.window.PointerEvent("pointerdown", { bubbles: true, pointerId: 1, pointerType: "touch" })));
      await change("World view zoom", "82.4", "input");
      await publish(camera(.4));
      assert.equal(slider.value, "82.4", "a delayed camera snapshot cannot reset the native drag");
      await act(async () => slider.dispatchEvent(new dom.window.PointerEvent("pointerup", { bubbles: true, pointerId: 1, pointerType: "touch" })));
      await publish(camera(.824));
      assert.equal(Number(slider.value), 82.4);
      await publish(camera(.6));
      assert.equal(slider.value, "60", "wheel or pinch changes synchronize an idle slider");
      unchanged();
    });

    await t.test("native range keys and controller actions have separate activation, including after blur", async () => {
      const slider = by("World view zoom");
      assert.ok(slider.closest("[data-controller-form]"), "the game controller can route this focused range as a form control");
      await act(async () => slider.focus());
      commands.length = 0;
      const key = new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true, cancelable: true });
      await act(async () => slider.dispatchEvent(key));
      assert.equal(key.defaultPrevented, false, "physical arrow input belongs to the native slider");
      assert.equal(commands.length, 0, "the menu handler cannot also increment a physical range key");
      // JSDOM has no native range-key default action; deliver its resulting input.
      await change("World view zoom", "60.1", "input");
      assert.equal(commands.length, 1);
      assert.deepEqual(commands[0], { type: "zoom-to", zoom: .601 });
      await act(async () => window.dispatchEvent(new dom.window.CustomEvent("avenlab:panel-action", { detail: "right" })));
      assert.equal(commands.length, 2);
      assert.deepEqual(commands[1], { type: "zoom-to", zoom: .626 });
      assert.equal(document.activeElement, slider);
      await act(async () => slider.dispatchEvent(new dom.window.PointerEvent("pointerdown", { bubbles: true, pointerId: 2, pointerType: "touch" })));
      await change("World view zoom", "84.5", "input");
      await publish(camera(.5));
      assert.equal(slider.value, "84.5");
      await act(async () => slider.blur());
      await publish(camera(.845));
      assert.equal(slider.value, "84.5", "a pending final camera sample synchronizes after blur");
      await publish(camera(.3));
      assert.equal(slider.value, "30", "later camera movement is no longer treated as a held slider");
      unchanged();
    });

    await t.test("detail and quick actions keep their existing ownership", async () => {
      await change("World view detail", "low");
      assert.equal(preferences.getState().detail, "low");
      await change("World view detail", "high");
      assert.equal(preferences.getState().detail, "high");
      await change("World view detail", "auto");
      await click("Fit current area"); assert.equal(fits, 1);
      await click("Hide editing panel"); assert.equal(panelToggles, 1);
      await click("Adjust world camera"); assert.equal(viewToggles, 1);
      await render({ hidden: true });
      assert.equal(by("Show editing panel").textContent, "Tools");
      unchanged();
    });

    await t.test("view adjustments expose 3D, Top, Plan, Pan and orbit without editing objects", async () => {
      await render({ cameraOpen: true });
      assert.equal(by("Adjust world camera").getAttribute("aria-expanded"), "true");
      await click("Orbit camera left"); assert.equal(commands.at(-1), "left");
      await click("Orbit camera right"); assert.equal(commands.at(-1), "right");
      await click("Top-down 3D world view");
      assert.equal(layout.getState().camera, "top");
      assert.equal(by("Orbit camera left").getAttribute("aria-disabled"), "true");
      await click("Angled 3D world view");
      assert.equal(layout.getState().camera, "iso");
      await click("Pan world camera"); assert.equal(layout.getState().navigation, "pan");
      await click("Pan world camera"); assert.equal(layout.getState().navigation, "orbit");
      await click("Toggle map plan"); assert.equal(layout.getState().view, "plan");
      assert.equal(by("World view zoom").disabled, true, "old 3D telemetry is not shown as plan width");
      await publish(worldViewSnapshot("plan", 512, 6, 1800, [20, 5, 30], null, 512));
      assert.equal(document.querySelector("output").textContent, "512 m");
      assert.match(document.querySelector("output").getAttribute("aria-label"), /plan width/);
      assert.equal(by("World view zoom").disabled, false);
      unchanged();
    });

    await t.test("Plan-only and blocked input states cannot activate another view or camera command", async () => {
      await render({ cameraOpen: true, planOnly: true });
      assert.equal(by("Angled 3D world view").getAttribute("aria-disabled"), "true");
      await click("Angled 3D world view");
      assert.equal(layout.getState().view, "plan");
      await act(async () => by("World view zoom").focus());
      await render({ cameraOpen: true, planOnly: true, disabled: true });
      const before = commands.length;
      assert.equal(by("World view zoom").disabled, true);
      assert.equal(by("World view detail").disabled, true);
      assert.equal(adjustWorldViewZoom("left"), false);
      await click("Zoom camera out");
      assert.equal(commands.length, before);
      unchanged();
    });
    window.removeEventListener("avenlab:world-camera", observe);
  } finally {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
