import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

test("Detailed Tools Files exports the current layout without changing it", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const values = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({
      root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, entries: [] },
      server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" },
      resolve: { dedupe: ["react", "react-dom"] },
    });
    const { LayoutInspector } = await vite.ssrLoadModule("/src/worldBuilder/panels/LayoutInspector.tsx");
    const { useLayoutStore } = await vite.ssrLoadModule("/src/worldBuilder/state/layoutStore.ts");
    const { emptyLayout, addPiece, layoutJSON } = await vite.ssrLoadModule("/src/worldBuilder/document/layoutDocument.ts");
    const doc = addPiece(emptyLayout("binational_practice"), "wall", [12, 0, 8]);
    useLayoutStore.setState({ doc, saved: doc, selected: null, selectedSpawn: null, placing: null });
    const exported = [];
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(createElement(LayoutInspector, {
      planOnly: false, modelReference: false, setPreview() {}, projectAction() {},
      importFile: async () => {}, exportLayout: () => exported.push(layoutJSON(useLayoutStore.getState().doc)),
    })));
    const button = label => [...document.querySelectorAll("button")].find(element => element.textContent.trim() === label);
    assert.ok(button("files"));
    await act(async () => button("files").click());
    const exportButton = button("Export layout JSON");
    assert.ok(exportButton, "the Files section exposes the export action");
    assert.equal(exportButton.disabled, false);
    await act(async () => exportButton.click());
    assert.equal(exported.length, 1, "one click emits one layout document");
    assert.deepEqual(JSON.parse(exported[0]), JSON.parse(layoutJSON(doc)));
    assert.equal(useLayoutStore.getState().doc, doc, "export preserves the current editing document");
    await act(async () => useLayoutStore.setState({ doc: null }));
    assert.equal(button("Export layout JSON").disabled, true, "an absent layout cannot be exported");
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
