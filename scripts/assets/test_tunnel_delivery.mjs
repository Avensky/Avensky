import assert from "node:assert/strict";
import test from "node:test";
import { modelAsset } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { savedLayouts } from "./authored_tunnels.mjs";
import { summarizeTunnels, tunnelDelivery } from "./tunnel_delivery.mjs";

const maps = savedLayouts();
const summit = maps.find(m => m.map_id === "summit_crossing");
const ids = ["roadtunnelentrance", "roadtunnel-30m", "roadtunnel-15m-tunnelexit", "underpath03"];
// Only the byte sizes are synthetic. Bind to the actual public catalog.
const inventory = ids.map((id, i) => {
  const {url, sha256} = modelAsset("wb-bridgeset-" + id).lods[0];
  return {url, sha256, size: 100 * (i + 1)};
});

test("local tunnel files have unknown byte costs and route-specific structural fallbacks", () => {
  const {combined, routes} = tunnelDelivery(maps);
  assert.deepEqual(combined.missingSizes, ids.map(id => "wb-bridgeset-" + id));
  assert.equal(combined.declaredBytes, null);
  assert.equal(combined.proxyOnly, 0);
  assert.equal(combined.placements, 13);
  assert.equal(combined.distinctFiles, 4);
  assert.equal(combined.collisionTriangles, 1046);
  assert.equal(combined.proxyTriangles, 2000);
  assert.deepEqual(Object.values(routes).map(r => [r.members, r.proxyTriangles, r.collisionTriangles]),
    [[3,602,284], [3,602,284], [4,796,478]]);
  const entrance = combined.failures.find(f => f.asset === "wb-bridgeset-roadtunnelentrance");
  assert.deepEqual(entrance.affected, Object.keys(routes).flatMap(map => [[map,"descent"],[map,"ascent"]]));
  assert.equal(entrance.proxyTriangles, 1428);
  assert.equal(entrance.collisionTriangles, 672);
});

test("synthetic sizes count repeated entrances once per route and once across routes", () => {
  const {combined, routes} = tunnelDelivery(maps, inventory);
  assert.equal(combined.declaredBytes, 1000);
  assert.deepEqual(Object.values(routes).map(r => r.declaredBytes), [600,600,1000]);
  const partial = tunnelDelivery(maps, inventory.slice(0,3));
  assert.equal(partial.combined.declaredBytes, null);
  assert.equal(partial.routes.summit_crossing.declaredBytes, null);
  assert.equal(partial.routes.alpine_circuit.declaredBytes, 600);
  assert.deepEqual(partial.combined.missingSizes, ["wb-bridgeset-underpath03"]);
});

test("stale revisions, duplicate URLs, invalid sizes and conflicting byte counts fail closed", () => {
  const row = inventory[0];
  for (const bad of [{sha256:"0".repeat(64)}, {size:-1}, {size:1.5}, {size:2**54}]) {
    assert.throws(() => tunnelDelivery(maps, [{...row, ...bad}]), /inventory/i);
  }
  assert.throws(() => tunnelDelivery(maps, [...inventory, row]), /inventory/i);
  assert.throws(() => tunnelDelivery(maps, [row, {...row, url:"local:alias", size:99}]), /inventory/i);
  const broken = structuredClone(summit);
  broken.authored_layout.objects.find(o => o.id === "bore").model.source_sha256 = "0".repeat(64);
  assert.throws(() => tunnelDelivery([broken], inventory), /authored tunnel/);
});

test("synthetic byte aliases deduplicate content but retain separate failure scopes", () => {
  const row = {map:"fixture", sha256:"a".repeat(64), size:1024, proxyTriangles:3, collisionTriangles:1};
  const report = summarizeTunnels([{...row, asset:"one", id:"a"}, {...row, asset:"two", id:"b"}]);
  assert.equal(report.declaredBytes, 1024);
  assert.equal(report.members, 2);
  assert.deepEqual(report.failures.map(f => f.affected), [[["fixture","a"]],[["fixture","b"]]]);
});

test("a masked placement already uses the proxy even when the local member loads", () => {
  const map = structuredClone(summit);
  map.authored_layout.objects.find(o => o.id === "descent").model.visible.details = false;
  const {combined} = tunnelDelivery([map], inventory);
  assert.equal(combined.proxyOnly, 1);
  assert.equal(combined.collisionTriangles, 478);
  assert.equal(combined.proxyTriangles, 796);
  assert.deepEqual(combined.failures[0].affected, [["summit_crossing","ascent"]]);
  assert.equal(combined.failures[0].proxyTriangles, 238);
});
