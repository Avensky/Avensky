import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";

test("production Plan touch navigation keeps editing commits separate from pinch gestures", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const globals = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, Element: dom.window.Element,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { LayoutPlan } = await load("worldBuilder/scene/LayoutPlan.tsx");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useBuilderStore: builder } = await load("worldBuilder/state/builderStore.ts");
    const { useWorldEditorNavigation: navigation } = await load("worldBuilder/state/worldEditorNavigation.ts");
    const { useWorldViewCamera: camera, sendWorldCameraCommand } = await load("worldBuilder/scene/worldViewCamera.ts");
    const { emptyLayout, addPiece } = await load("worldBuilder/document/layoutDocument.ts");
    root = createRoot(document.getElementById("root"));
    const captures = new Set(); let svg;
    const reset = async ({ placing = false, tool = "select" } = {}) => {
      await act(async () => root.render(null)); captures.clear();
      const base = addPiece(emptyLayout("plan-touch"), "wall", [0, 0, 0], 0);
      const doc = { ...base, groups: [{ id: "district", name: "Current district", kind: "district", parentId: null,
        objectIds: [base.objects[0].id], bounds: { min: [-40, 0, -40], max: [40, 20, 40] } }] };
      await act(async () => {
        builder.setState({ doc: null, loadingMap: null });
        navigation.setState({ scopeId: "district" });
        layout.setState({ doc, saved: doc, projectId: null, past: [], future: [], selected: doc.objects[0].id,
          selectedSpawn: null, placing: placing ? "wall" : null, cursor: [0, 8, 0], placementYaw: 0,
          snap: .5, angleSnap: 15, magnet: false, placementLevel: "floor2", view: "plan", focus: "layout", tool,
          navigation: "orbit", wireframe: false });
        root.render(h(LayoutPlan));
      });
      svg = document.querySelector("svg.layout-plan");
      svg.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, 800, 600);
      svg.setPointerCapture = id => captures.add(id);
      svg.hasPointerCapture = id => captures.has(id);
      svg.releasePointerCapture = id => captures.delete(id);
      return doc;
    };
    const pointer = (type, id, x, y, pointerType = "touch", target = svg) => act(async () => {
      const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
      Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: pointerType }, isPrimary: { value: id === 1 } });
      target.dispatchEvent(event);
    });
    const width = () => Number(svg.getAttribute("viewBox").split(" ")[2]);

    await t.test("continuous commands retain scope, draft, selection and view center", async () => {
      const doc = await reset();
      const initial = svg.getAttribute("viewBox").split(" ").map(Number), selected = layout.getState().selected;
      await act(async () => sendWorldCameraCommand({ type: "zoom-to", zoom: .7 }));
      const next = svg.getAttribute("viewBox").split(" ").map(Number);
      assert.notEqual(next[2], initial[2]);
      assert.ok(Math.abs(next[0] + next[2] / 2 - initial[0] - initial[2] / 2) < 1e-7);
      assert.ok(Math.abs(next[1] + next[3] / 2 - initial[1] - initial[3] / 2) < 1e-7);
      assert.equal(layout.getState().doc, doc); assert.equal(layout.getState().past.length, 0);
      assert.equal(layout.getState().selected, selected); assert.equal(navigation.getState().scopeId, "district");
      const valid = svg.getAttribute("viewBox");
      await act(async () => window.dispatchEvent(new CustomEvent("avenlab:world-camera", { detail: { type: "zoom-to", zoom: NaN } })));
      assert.equal(svg.getAttribute("viewBox"), valid);
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 110)); });
      assert.equal(camera.getState().view.kind, "plan");
      assert.equal(camera.getState().view.height, null);
      assert.equal(camera.getState().view.value, width());
    });

    await t.test("a pinch while placing never commits the first finger's pending placement", async () => {
      const doc = await reset({ placing: true }), before = width();
      await pointer("pointerdown", 1, 360, 300);
      assert.equal(layout.getState().doc, doc, "touch placement waits for release");
      await pointer("pointerdown", 2, 480, 300);
      await pointer("pointermove", 2, 620, 300);
      assert.ok(width() < before, "pinch-out moves continuously closer");
      await pointer("pointerup", 1, 360, 300);
      await pointer("pointermove", 2, 650, 300);
      await pointer("pointerup", 2, 650, 300);
      assert.equal(layout.getState().doc, doc); assert.equal(layout.getState().past.length, 0);
      assert.equal(layout.getState().placing, "wall"); assert.equal(navigation.getState().scopeId, "district");
      assert.equal(captures.size, 0);
      assert.equal(camera.getState().view.value, width(), "the final pinch state is published on release");
      await pointer("pointerdown", 3, 400, 330);
      await pointer("pointermove", 3, 450, 330); await pointer("pointermove", 3, 400, 330);
      await pointer("pointerup", 3, 400, 330);
      assert.equal(layout.getState().doc, doc, "an out-and-back drag is not a placement tap");
    });

    await t.test("pinch cancels an in-progress object transform before its undoable commit", async () => {
      const doc = await reset({ tool: "translate" }), selected = layout.getState().selected;
      await pointer("pointerdown", 1, 400, 300);
      await pointer("pointermove", 1, 430, 300);
      assert.equal(layout.getState().doc, doc, "a drag is still only a visual preview");
      assert.ok(svg.querySelector('g[transform*="translate("]'), "the preview transform is drawn");
      await pointer("pointerdown", 2, 520, 300);
      await pointer("pointermove", 2, 660, 330);
      await pointer("pointerup", 2, 660, 330);
      await pointer("pointerup", 1, 430, 300);
      assert.equal(layout.getState().doc, doc); assert.equal(layout.getState().past.length, 0);
      assert.equal(layout.getState().selected, selected);
    });

    await t.test("single touch taps and single-object drags still create one intended edit", async () => {
      const doc = await reset({ placing: true });
      await pointer("pointerdown", 1, 400, 350);
      assert.equal(layout.getState().doc, doc);
      await pointer("pointerup", 1, 400, 350);
      assert.equal(layout.getState().doc.objects.length, doc.objects.length + 1);
      assert.equal(layout.getState().doc.objects.at(-1).position[1], 8, "placement retains the working floor");
      assert.equal(layout.getState().past.length, 1);
      const beforeDrag = await reset({ tool: "translate" });
      await pointer("pointerdown", 1, 400, 300);
      await pointer("pointermove", 1, 450, 300);
      await pointer("pointerup", 1, 450, 300);
      assert.notEqual(layout.getState().doc, beforeDrag);
      assert.equal(layout.getState().past.length, 1);
      assert.notEqual(layout.getState().doc.objects[0].position[0], 0);
    });

    await t.test("cancel and lost capture discard pending taps; the next clean gesture works", async () => {
      for (const ending of ["pointercancel", "lostpointercapture"]) {
        const doc = await reset({ placing: true });
        await pointer("pointerdown", 1, 380, 300); await pointer("pointerdown", 2, 520, 300);
        await pointer("pointermove", 2, 610, 300); await pointer(ending, 1, 380, 300);
        await pointer("pointerup", 2, 610, 300);
        assert.equal(layout.getState().doc, doc); assert.equal(captures.size, 0);
        await pointer("pointerdown", 3, 400, 330); await pointer("pointerup", 3, 400, 330);
        assert.equal(layout.getState().doc.objects.length, doc.objects.length + 1);
        assert.equal(layout.getState().past.length, 1);
      }
    });

    await t.test("site-pick owners receive a completed tap but never a pinch's first finger", async () => {
      const doc = await reset(); let picks = 0;
      const pick = event => { picks++; event.preventDefault(); };
      window.addEventListener("avenlab:pick-scene-site", pick);
      try {
        await pointer("pointerdown", 1, 340, 300); await pointer("pointerdown", 2, 500, 300);
        await pointer("pointermove", 2, 620, 300); await pointer("pointerup", 1, 340, 300); await pointer("pointerup", 2, 620, 300);
        assert.equal(picks, 0);
        await pointer("pointerdown", 3, 400, 350); assert.equal(picks, 0);
        await pointer("pointerup", 3, 400, 350); assert.equal(picks, 1);
        assert.equal(layout.getState().doc, doc); assert.equal(layout.getState().past.length, 0);
      } finally { window.removeEventListener("avenlab:pick-scene-site", pick); }
    });

    await t.test("mouse placement retains its existing pointer-down path", async () => {
      const doc = await reset({ placing: true });
      await pointer("pointerdown", 1, 400, 350, "mouse");
      assert.equal(layout.getState().doc.objects.length, doc.objects.length + 1);
      await pointer("pointerup", 1, 400, 350, "mouse");
      assert.equal(layout.getState().past.length, 1);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close(); dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
