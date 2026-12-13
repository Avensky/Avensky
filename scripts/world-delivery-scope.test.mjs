import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { collectWorldDeliveryScope, installedWorldLayouts } from "./world-delivery-scope.mjs";
import { collectApprovedPrivateAssets, localAsset } from "../frontend/scripts/staging-release.mjs";
import { emptyLayout } from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { sceneTemplate } from "../frontend/src/worldBuilder/generation/sceneKits.ts";
import { LOFT_INTERIOR_13, loftInterior13Assets } from "../frontend/src/worldBuilder/models/loftInterior13.ts";
import { modelAsset } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { searchWorldProps } from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";
import { CORNER_HOTEL_ACCESS, cornerHotelAccessAssets, cornerHotelRequiredModels } from "../frontend/src/worldBuilder/models/cornerHotelAccess.ts";

const read = file => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
const registered = collectApprovedPrivateAssets(read("frontend/scripts/staging-private-asset-catalogs.json").map(read));
const pending = collectApprovedPrivateAssets([read("frontend/scripts/staging-loft-interior-13.json")]);
// Keep the unavailable-candidate cases independent of the now-active release.
const approved = Object.fromEntries(Object.entries(registered).filter(([url]) => !pending[url]));
const props = searchWorldProps("");
const definition = id => {
  const prop = props.find(prop => prop.id === "prefab-" + id);
  assert.ok(prop, "Missing real prefab definition for " + id);
  return prop;
};
const arcade = modelAsset("tricities-arcade");
const activeDefinition = definition(arcade.id);
const loftDefinitions = loftInterior13Assets.map(asset => definition(asset.id));
const loft = emptyLayout("delivery_scope_loft");
loft.objects = sceneTemplate(loft, LOFT_INTERIOR_13).objects;
const collect = overrides => collectWorldDeliveryScope({
  approved, pendingAssets: pending, layouts: [],
  definitions: [activeDefinition, ...loftDefinitions],
  hasLocal: url => !pending[url] && existsSync(localAsset(url)),
  ...overrides,
});

test("the installed scope includes the verified loft revision without losing existing active assets", () => {
  const scope = collectWorldDeliveryScope();
  assert.ok(scope.length > 0);
  assert.ok(scope.some(row => row.url === arcade.lods[0].url));
  const loftRows = scope.filter(row => pending[row.url]);
  assert.equal(loftRows.length, 14);
  assert.equal(loftRows.reduce((total, row) => total + row.size, 0), 29_039_800);
  for (const row of loftRows) {
    assert.deepEqual({ sha256: row.sha256, size: row.size }, pending[row.url]);
    assert.deepEqual(registered[row.url], pending[row.url]);
  }
  const installed = read("frontend/src/store/selection/generated/maps.json");
  assert.deepEqual(installedWorldLayouts().map(layout => layout.map_id), installed.filter(({ id }) =>
    read(`avenlab-server/src/assets/blocks/${id}_colliders.json`).authored_layout).map(({ id }) => id));
  assert.ok(scope.some(row => row.items.some(id => id.startsWith("world:american_three_cities:"))));
});

test("an unplaced candidate exemption requires its exact pending URL and digest", () => {
  const scope = collect();
  assert.ok(scope.every(row => !pending[row.url]));
  const asset = loftInterior13Assets[0], url = asset.lods[0].url;
  const definitions = [activeDefinition, definition(asset.id)];
  assert.throws(() => collect({ definitions, pendingAssets: {
    ...pending, [url]: { ...pending[url], sha256: "0".repeat(64) },
  } }), /No private registration or local model/);
  const otherUrl = { ...pending };
  delete otherUrl[url];
  otherUrl["/models/interiors/loft13/unreviewed.glb"] = pending[url];
  assert.throws(() => collect({ definitions, pendingAssets: otherUrl }), /No private registration or local model/);
});

test("each unavailable loft asset blocks an actual saved world placement", () => {
  // Use the real 20-object scene kit, so every one of its 14 distinct required
  // models is exercised rather than just a hand-authored shell placeholder.
  for (const asset of loftInterior13Assets) {
    const registered = { ...approved, ...pending };
    delete registered[asset.lods[0].url];
    assert.throws(() => collect({ approved: registered, layouts: [loft] }), error =>
      /No private registration or local model for world:delivery_scope_loft:/.test(error.message)
      && error.message.includes(asset.lods[0].url));
  }
});

test("registered loft placements enter the scope with their exact approved metadata", () => {
  const scope = collect({ approved: { ...approved, ...pending }, layouts: [loft], definitions: [] });
  assert.equal(scope.length, loftInterior13Assets.length);
  for (const row of scope) {
    assert.deepEqual({ sha256: row.sha256, size: row.size }, pending[row.url]);
    assert.ok(row.items.every(id => id.startsWith("world:delivery_scope_loft:")));
  }
  assert.equal(scope.reduce((sum, row) => sum + row.items.length, 0), loft.objects.length);
  const url = loftInterior13Assets[0].lods[0].url;
  assert.throws(() => collect({ approved: {
    ...approved, ...pending, [url]: { ...pending[url], sha256: "0".repeat(64) },
  } }), /Catalog digest mismatch/);
});

test("a pending fallback cannot satisfy a placed model's dependency", () => {
  const fallback = modelAsset(arcade.fallbackAsset), url = fallback.lods[0].url;
  const registered = { ...approved };
  delete registered[url];
  const options = {
    approved: registered,
    pendingAssets: { [url]: { sha256: fallback.lods[0].sha256, size: 100 } },
    definitions: [activeDefinition],
    hasLocal: path => path !== url && existsSync(localAsset(path)),
  };
  assert.ok(collect(options).every(row => row.url !== url));
  assert.throws(() => collect({ ...options, layouts: [{ map_id: "fallback_probe", objects: [{
    id: "arcade", model: { asset: arcade.id, source_sha256: arcade.lods[0].sha256 },
  }] }] }), /No private registration or local model for world:fallback_probe:arcade/);
});

test("noncandidate missing models and stale saved revisions still fail", () => {
  const registered = { ...approved };
  delete registered[arcade.lods[0].url];
  assert.throws(() => collect({ approved: registered }), /No private registration or local model for prefab-tricities-arcade/);
  const stale = structuredClone(loft);
  stale.objects[0].model.source_sha256 = "0".repeat(64);
  assert.throws(() => collect({ approved: { ...approved, ...pending }, layouts: [stale] }), /Placed model revision mismatch/);
});

test("pending definitions alone do not create a fictitious private delivery scope", () => {
  assert.throws(() => collect({ definitions: loftDefinitions }), /Empty private World Builder scope/);
});

test("Corner Hotel definitions remain pending while all sixteen saved model dependencies stay mandatory", () => {
  const candidate = collectApprovedPrivateAssets([read("frontend/scripts/pending-corner-hotel-access.json")]);
  const definitions = cornerHotelAccessAssets.map(asset => definition(asset.id));
  assert.ok(Object.keys(candidate).every(url => !registered[url]));
  const scope = collectWorldDeliveryScope();
  assert.ok(scope.every(row => !candidate[row.url]));
  const options = {approved:registered,pendingAssets:candidate,layouts:[],definitions:[activeDefinition,...definitions],
    hasLocal:url=>!candidate[url] && existsSync(localAsset(url))};
  assert.ok(collectWorldDeliveryScope(options).every(row => !candidate[row.url]));
  for (const asset of cornerHotelAccessAssets) {
    const wrong = {...candidate,[asset.lods[0].url]:{...candidate[asset.lods[0].url],sha256:"0".repeat(64)}};
    assert.throws(()=>collectWorldDeliveryScope({...options,pendingAssets:wrong}),/No private registration/);
  }
  const layout = emptyLayout("corner_hotel_delivery");
  layout.objects = sceneTemplate(layout,CORNER_HOTEL_ACCESS).objects;
  assert.equal(layout.objects.length,22);
  for (const asset of cornerHotelRequiredModels) {
    const reviewed = {...registered,...candidate}; delete reviewed[asset.lods[0].url];
    assert.throws(()=>collectWorldDeliveryScope({...options,approved:reviewed,layouts:[layout],definitions:[]}),error =>
      /No private registration.*world:corner_hotel_delivery:/.test(error.message) && error.message.includes(asset.lods[0].url));
  }
  const ready = collectWorldDeliveryScope({...options,approved:{...registered,...candidate},layouts:[layout],definitions:[]});
  assert.equal(ready.length,16);
  assert.equal(ready.reduce((sum,row)=>sum+row.items.length,0),22);
  for (const row of ready) assert.deepEqual({sha256:row.sha256,size:row.size},({...registered,...candidate})[row.url]);
  const stale = structuredClone(layout); stale.objects[0].model.source_sha256="0".repeat(64);
  assert.throws(()=>collectWorldDeliveryScope({...options,approved:{...registered,...candidate},layouts:[stale]}),/Placed model revision mismatch/);
});

test("Modern House 16 stays out of releases until one registered model covers all thirteen placed roots", async () => {
  const { MODERN_HOUSE_16, modernHouse16Assets, house16Bundle } =
    await import("../frontend/src/worldBuilder/models/modernHouse16.ts");
  const manifest = collectApprovedPrivateAssets([read("frontend/scripts/pending-modern-house-16.json")]);
  const { url, sha256, size } = house16Bundle;
  assert.deepEqual(manifest[url], { sha256, size });
  assert.equal(registered[url], undefined);
  const definitions = [activeDefinition, ...modernHouse16Assets.map(a => definition(a.id))];
  const options = { approved: registered, definitions, layouts: [], hasLocal: path => path !== url && existsSync(localAsset(path)) };
  assert.ok(collectWorldDeliveryScope(options).every(row => row.url !== url));
  assert.throws(() => collectWorldDeliveryScope({ ...options, pendingAssets: {} }), /No private registration/);
  const layout = emptyLayout("modern_house_preview");
  layout.objects = sceneTemplate(layout, MODERN_HOUSE_16).objects;
  const placed = { ...options, definitions: [], layouts: [layout] };
  assert.throws(() => collectWorldDeliveryScope(placed), /No private registration.*world:modern_house_preview:/);
  const rows = collectWorldDeliveryScope({ ...placed, approved: { ...registered, ...manifest } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].items.length, 13);
  assert.equal(rows[0].sha256, sha256);
});
