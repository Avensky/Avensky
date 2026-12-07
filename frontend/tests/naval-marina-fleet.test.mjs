import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import marina from "../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };
import assets from "../scripts/staging-marina-fleet.json" with { type: "json" };
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { stagingSceneryFor } from "../src/worldBuilder/props/stagingScenery.ts";

const powered = ["red-center-console", "classic-wood-runabout", "flybridge-cruiser", "stepped-glass-superyacht"];
const idFor = slug => "stage-marina-" + slug;
// Local eye points independently fitted to each private helm or bridge deck, measured from the keel.
const eyeHeights = { "red-center-console": 1.82, "classic-wood-runabout": 1.33,
  "flybridge-cruiser": 5.05, "stepped-glass-superyacht": 8.39 };
const release = { id: "marina-test", paths: Object.fromEntries(assets.map(({url}) => [url, true])) };

test("the Fleet picker separates four powered launches from four moored boat previews", async t => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom", logLevel: "error", define: { __STAGING_ASSET_RELEASE__: JSON.stringify(release) } });
  t.after(() => vite.close());
  const { StagingFleetPicker } = await vite.ssrLoadModule("/src/game/social/StagingFleetPicker.tsx");
  const { useSocialStore } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
  const { DRIVER_EYE_SOCKETS } = await vite.ssrLoadModule("/src/components/camera/driverCameraProfile.ts");
  const view = { current_world_id: 7, worlds: [{id: 7, staging_marina: true}] };
  // React server rendering uses the store's initial snapshot.
  useSocialStore.getInitialState().view = view;
  const render = () => renderToStaticMarkup(createElement(StagingFleetPicker));
  const html = render();
  const boatGroup = html.match(/<optgroup label="Boats and ships">(.*?)<\/optgroup>/s)?.[1];
  assert.ok(boatGroup);
  const mooredGroup = html.match(/<optgroup label="Moored boats · preview">(.*?)<\/optgroup>/s)?.[1];
  assert.ok(mooredGroup);
  const { availableMooredPreviews } = await vite.ssrLoadModule("/src/game/social/stagingFleet.ts");
  const previews = availableMooredPreviews();
  assert.equal(previews.length, 4);
  for (const boat of marina.collectionMoorings) {
    if (!powered.some(slug => idFor(slug) === boat.piece)) {
      assert.ok(!boatGroup.includes(boat.piece));
      assert.ok(mooredGroup.includes('value="' + boat.piece + '"'), boat.piece);
      assert.equal(previews.find(preview => preview.id === boat.piece)?.url, stagingSceneryFor(boat.piece).urls[1]);
      assert.equal(stagingTestVehicle(boat.piece), undefined);
      continue;
    }
    assert.ok(!mooredGroup.includes(boat.piece));
    assert.ok(boatGroup.includes('value="' + boat.piece + '"'), boat.piece);
    const craft = stagingTestVehicle(boat.piece);
    const scenery = stagingSceneryFor(boat.piece);
    assert.equal(craft.url, scenery.urls[0]);
    assert.ok(craft.url.endsWith("-helm.glb"));
    assert.deepEqual(craft.transform.size, boat.size);
    assert.deepEqual(craft.transform.rawSize, boat.size);
    assert.deepEqual(craft.dimensions, boat.size);
    assert.equal(craft.transform.yaw, 0);
    assert.equal(craft.originY, boat.draft);
    const [x, y, z] = DRIVER_EYE_SOCKETS[boat.piece];
    assert.ok(Math.abs(x) < boat.size[0]/2 && y > 0 && Math.abs(z) < boat.size[2]/2, boat.piece);
    assert.ok(Math.abs(y + boat.draft - eyeHeights[boat.piece.slice("stage-marina-".length)]) < .001, boat.piece);
  }
  view.worlds[0].staging_marina = false;
  assert.equal(render(), "");
});
