import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";
import { stagingRelease } from "../scripts/staging-release.mjs";

const loaderId = "\0virtual:arrival-loader";
const facade = "/models/harbor-generated/dock-facades.glb";

// Keep the real release lookup, installed Harbor and quality settings. Only the
// network/decoder is replaced; resolving an unpublished URL still throws.
async function setup(t, includeFacade = false) {
  const release = stagingRelease();
  const paths = Object.fromEntries(Object.keys(release.assets).map(path => [path, true]));
  delete paths[facade];
  if (includeFacade) paths[facade] = true;
  const vite = await createServer({ appType: "custom", logLevel: "error",
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: release.id, paths }) },
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{ name: "arrival-loader", enforce: "pre",
      resolveId(id) { if (id.endsWith("/assets/useAssetGLTF") || id === "virtual:arrival-loader") return loaderId; },
      load(id) { if (id === loaderId) return `
        import { assetUrl } from "/src/assets/runtimeAssets.ts";
        export const warmed = [];
        export const useAssetGLTF = Object.assign(() => {}, {
          preload(url) { warmed.push(assetUrl(url)); }
        });
      `; },
    }],
  });
  t.after(() => vite.close());
  const { preloadWorldApproach } = await vite.ssrLoadModule("/src/game/modes/preloadWorldApproach.ts");
  const { useRenderSettingsStore: render } = await vite.ssrLoadModule("/src/store/presentation/renderSettingsStore.ts");
  const { useEditorPreferences: editor } = await vite.ssrLoadModule("/src/worldBuilder/state/editorPreferences.ts");
  const { warmed } = await vite.ssrLoadModule("virtual:arrival-loader");
  const map = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json", import.meta.url), "utf8"));
  map.map_id = "harbor_gate";
  return { preloadWorldApproach, render, editor, warmed, map };
}

test("Enter World can warm the real Harbor when its optional facade bake is absent from staging", async t => {
  const { preloadWorldApproach, render, editor, warmed, map } = await setup(t);
  for (const environmentMode of ["collider", "hybrid", "glb"]) {
    for (const detail of ["low", "auto", "high"]) {
      warmed.length = 0;
      render.setState({ environmentMode, cityQuality: "fast" });
      editor.setState({ detail });
      assert.doesNotThrow(() => preloadWorldApproach(map));
      assert(warmed.length > 0 && warmed.length <= 3, "the available road tier still warms within the bounded budget");
      assert(warmed.every(url => !url.endsWith(facade)), "missing decorative scenery cannot reject admission");
    }
  }
});

test("an included facade still preloads and a hidden world requests no scenery", async t => {
  const { preloadWorldApproach, render, warmed, map } = await setup(t, true);
  render.setState({ environmentMode: "hybrid" });
  preloadWorldApproach(map);
  assert(warmed.some(url => url.endsWith(facade)), "optional art remains enabled when the release actually includes it");
  assert(warmed.length <= 3);
  warmed.length = 0;
  render.setState({ environmentMode: "hidden" });
  preloadWorldApproach(map);
  assert.deepEqual(warmed, []);
});
