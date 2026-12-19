import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const fixtures = new URL("../../avenlab-server/tests/fixtures/", import.meta.url);

test("the public integration fixture is original, bounded, and bound to its own identity", async () => {
  const bytes = await readFile(new URL("public-mall-colliders.json", fixtures));
  const catalog = JSON.parse(await readFile(new URL("public-mall-catalog.json", fixtures), "utf8"));
  const production = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/models/shopping-mall.json", import.meta.url), "utf8"));
  const payload = JSON.parse(bytes);
  assert.equal(catalog.ready, true, "fixture startup must exercise required collision loading");
  assert.equal(catalog.collision.size, bytes.length);
  assert.equal(catalog.collision.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.notEqual(catalog.collision.url, production.collision.url);
  assert.notEqual(catalog.collision.sha256, production.collision.sha256);
  assert.notEqual(catalog.assets[0].lods[0].sha256, production.assets[0].lods[0].sha256,
    "the synthetic fixture cannot impersonate the purchased model revision");
  assert.equal(payload.format, "avensky-shopping-mall-collision");
  assert.equal(payload.version, 1);
  assert.equal(payload.assets.length, 1);
  const [asset] = payload.assets;
  assert.equal(asset.id, catalog.assets[0].id);
  assert.deepEqual(asset.size, catalog.assets[0].size);
  assert.deepEqual(asset.lods, catalog.assets[0].lods);
  assert.deepEqual(asset.colliders.map(mesh => mesh.role), ["floor", "walls", "roof"]);
  assert.equal(asset.colliders.reduce((n, mesh) => n + mesh.vertices.length, 0), 12);
  assert.equal(asset.colliders.reduce((n, mesh) => n + mesh.indices.length, 0), 6);
  assert(bytes.length < 4096, "only the three original test quads belong in this public fixture");
});
