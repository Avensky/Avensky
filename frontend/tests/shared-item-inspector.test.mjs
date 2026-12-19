import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("workshop inspector exposes the shared item and its actual collision model without building-only controls", async () => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" } });
  try {
    const { ModelInspector } = await vite.ssrLoadModule("/src/worldBuilder/models/ModelInspector.tsx");
    const { addPiece, emptyLayout } = await vite.ssrLoadModule("/src/worldBuilder/document/layoutDocument.ts");
    const item = addPiece(emptyLayout("shared_item_fixture"), "prefab-garage-workshop-1104", [0, 0, 0]).objects[0];
    const html = renderToStaticMarkup(createElement(ModelInspector, { item }));
    assert.match(html, /Available in World Builder and your garage/);
    assert.match(html, /Solid outline/);
    assert.match(html, /Spaces under benches and inside shelves stay solid/);
    assert.equal((html.match(/type="checkbox"/g) ?? []).length, 2);
    assert.doesNotMatch(html, /Roof and ceiling|selection garage keeps/);
    const locked = renderToStaticMarkup(createElement(ModelInspector, { item: { ...item, locked: true } }));
    assert.equal((locked.match(/disabled=""/g) ?? []).length, 2);
  } finally { await vite.close(); }
});
