import assert from "node:assert/strict";
import test from "node:test";
import { Bone, CylinderGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";
import { createServer } from "vite";

function band(skeleton, name, radius, low, high, joint = 0) {
  const geometry = new CylinderGeometry(radius, radius, high - low, 16, 4, true).translate(0, (low + high) / 2, .025);
  const { count } = geometry.attributes.position;
  const joints = new Uint16BufferAttribute(new Uint16Array(count * 4), 4);
  const weights = new Float32BufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; ++i) {
    joints.setX(i, joint);
    weights.setX(i, 1);
  }
  geometry.setAttribute("skinIndex", joints);
  geometry.setAttribute("skinWeight", weights);
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = name;
  mesh.bind(skeleton);
  return mesh;
}

async function modules(t) {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: "custom", logLevel: "error",
  });
  t.after(() => vite.close());
  return name => vite.ssrLoadModule("/src/game/characters/" + name + ".ts");
}

test("Village layers ease only a worn belt and restore its actor-owned fit after waist swaps", async t => {
  const load = await modules(t);
  const { prepareWardrobeGarments } = await load("wardrobeGarmentFit");
  const { getWardrobeGarment } = await load("wardrobeGarments");
  const { wardrobeFitCache } = await load("wardrobeFitCache");
  const { prepareSkirtCorsetFit } = await load("gothicCorsetTuck");
  const skeleton = new Skeleton([new Bone(), new Bone()]);
  const donor = band(skeleton, "BODY_WARDROBE", .105, .94, 1.32);
  const poses = ["over", "tucked", "over", "tucked"];
  const eligible = ["stock", "both", "belt", "skirt"];
  let reference;
  wardrobeFitCache.clear();
  for (const mode of [...eligible, "no-belt", "no-skirt", "other-cut", "missing-donor", "other-body"]) {
    const root = new Group(), group = new Group();
    const actor = band(skeleton, mode === "other-body" ? "BODY_WARDROBE" : "BODY_OUTFIT_CUT", .105, .94, 1.32);
    const skirt = band(skeleton, "CLOTH_BOTTOM_SKIRT", .13, .95, 1.11, mode === "both" ? 1 : 0);
    const belt = band(skeleton, "ACC_BELT", .14, 1.09, 1.13);
    const shell = band(skeleton, "CLOTH_CORSET_TUCKED", .15, 1.07, 1.23);
    root.add(actor, skirt, belt);
    group.add(shell);
    const items = ["belt", "skirt"].filter(slot => mode === slot || mode === "both")
      .map(slot => ({ item: getWardrobeGarment("village-" + slot), scene: root }));
    const removed = mode === "no-belt" ? ["belt"] : mode === "no-skirt" ? ["village-skirt"] : [];
    const corset = { group, layeredVillageTuck: mode !== "other-cut", apply() {} };
    const original = belt.geometry, initial = shell.geometry;
    const before = original.attributes.position.array.slice();
    const hits = wardrobeFitCache.stats.hits;
    const fit = prepareWardrobeGarments(root, items, mode === "missing-donor" ? undefined : donor, corset, removed);
    const active = root.getObjectByName("wardrobe-village-belt")?.getObjectByName("ACC_BELT") ?? belt;
    const shouldFit = eligible.includes(mode);
    let fitted, released = 0;
    for (const waist of poses) {
      fit.apply({ character: { id: "mara-vega" }, corset: { waist }, overEase: 0, appearance: { color: "original" }, outfit: { id: "village" } });
      if (waist === "tucked" && shouldFit) {
        if (!fitted) {
          fitted = active.geometry;
          assert.notEqual(fitted, original, mode);
          fitted.addEventListener("dispose", () => ++released);
          const pos = fitted.attributes.position;
          reference ??= pos.array.slice();
          assert.deepEqual(pos.array, reference);
          assert(Math.abs(pos.getZ(0) - before[2] - .004) < 1e-6, "ease the top edge by 4 mm");
          assert.equal(pos.getZ(pos.count - 1), before.at(-1), "lower edge stays anchored");
          assert.deepEqual(fitted.attributes.uv.array, original.attributes.uv.array);
          assert.deepEqual(fitted.index.array, original.index.array);
        }
        assert.equal(active.geometry, fitted);
      } else assert.equal(active.geometry, original, mode);
      if (active !== belt) assert.equal(belt.geometry, original);
    }
    if (mode === "both") {
      assert(wardrobeFitCache.stats.hits > hits, "reuse the same shape across equivalent choices");
      assert.equal(shell.geometry.attributes.skinIndex.getX(shell.geometry.attributes.position.count - 1), 1,
        "use the current skirt's weights even on a shape cache hit");
    }
    if (shouldFit) assert.notEqual(shell.geometry, initial);
    else assert.equal(shell.geometry, initial);
    fit.dispose();
    assert.equal(active.geometry, original);
    assert.equal(shell.geometry, initial);
    assert.equal(released, Number(shouldFit));
    assert.deepEqual(original.attributes.position.array, before);
    if (mode === "stock") {
      const misses = wardrobeFitCache.stats.misses;
      const riding = prepareSkirtCorsetFit(group, [skirt, belt], donor.geometry, "riding");
      assert.equal(wardrobeFitCache.stats.misses, misses + 1, "the riding fit has a separate cache key");
      riding.dispose();
    }
    for (const part of [actor, skirt, belt, shell]) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
  donor.geometry.dispose();
  donor.material.dispose();
  skeleton.dispose();
  wardrobeFitCache.clear();
});

test("a missing donor skin can be restored without reusing stale weights", async t => {
  const load = await modules(t);
  const { prepareSkirtCorsetFit } = await load("gothicCorsetTuck");
  const { wardrobeFitCache } = await load("wardrobeFitCache");
  const skeleton = new Skeleton([new Bone(), new Bone()]);
  const donor = band(skeleton, "BODY_WARDROBE", .105, .94, 1.32);
  const skirt = band(skeleton, "CLOTH_BOTTOM_SKIRT", .13, .95, 1.11, 1);
  const belt = band(skeleton, "ACC_BELT", .14, 1.09, 1.13);
  const shell = band(skeleton, "CLOTH_CORSET_TUCKED", .15, 1.07, 1.23);
  const facing = band(skeleton, "CLOTH_CORSET_WAIST_TUCKED", .145, 1.075, 1.12);
  const group = new Group().add(shell, facing);
  const weight = skirt.geometry.getAttribute("skinWeight");
  const index = skirt.geometry.getAttribute("skinIndex");
  wardrobeFitCache.clear();
  t.after(() => {
    wardrobeFitCache.clear();
    skeleton.dispose();
    for (const m of [donor, skirt, belt, shell, facing]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  });
  const sample = joint => {
    const fit = prepareSkirtCorsetFit(group, [skirt, belt], donor.geometry, "village");
    try {
      for (const m of [shell, facing]) {
        const skin = m.geometry.getAttribute("skinIndex");
        assert.equal(skin.getX(skin.count - 1), joint);
      }
      return [shell, facing].map(m => ["position", "normal", "skinIndex", "skinWeight"].map(k =>
        m.geometry.getAttribute(k).array.slice()));
    } finally { fit.dispose(); }
  };
  skirt.geometry.deleteAttribute("skinWeight");
  sample(0);
  const shapeOnly = wardrobeFitCache.stats.bytes;
  skirt.geometry.setAttribute("skinWeight", weight);
  const first = sample(1);
  assert(wardrobeFitCache.stats.bytes > shapeOnly, "attach the lookup only when a complete donor is available");
  for (let i = 0; i < index.count; i++) index.setX(i, 0);
  sample(0);
  for (let i = 0; i < index.count; i++) index.setX(i, 1);
  assert.deepEqual(sample(1), first);
  assert.equal(wardrobeFitCache.stats.misses, 1);
  assert.equal(wardrobeFitCache.stats.hits, 3);
});

test("contact tables fit the byte limit and give way to reusable shapes", async t => {
  const load = await modules(t);
  const { WardrobeFitCache } = await load("wardrobeFitCache");
  const scope = {}, probe = new WardrobeFitCache();
  const run = (cache, key, attach) => cache.fit(scope, key, [], [], () => [], attach);
  run(probe, "a");
  const shape = probe.stats.bytes;
  const cache = new WardrobeFitCache(shape * 2, 2);
  const backing = new Uint32Array(1024);
  backing[100] = 17;
  run(cache, "a", () => backing.subarray(100, 101));
  assert.equal(cache.stats.bytes, shape + 4);
  backing[100] = 0;
  run(cache, "a", (_, ids) => {
    assert.equal(ids[0], 17);
    assert.equal(ids.buffer.byteLength, 4);
  });
  run(cache, "b");
  assert.equal(cache.stats.entries, 2);
  assert.equal(cache.stats.bytes, 2 * shape);
  run(cache, "a", (_, ids) => {
    assert.equal(ids, undefined);
    return backing;
  });
  assert.equal(cache.stats.hits, 2);
  assert.equal(cache.stats.bytes, cache.maxBytes);
  cache.clear();
  assert.equal(cache.stats.bytes, 0);

  // The mandatory entry eviction already creates enough room for the third shape.
  const two = new WardrobeFitCache(shape * 2 + 4, 2);
  run(two, "a");
  run(two, "b", () => Uint32Array.of(8));
  run(two, "c");
  run(two, "b", (_, ids) => assert.equal(ids[0], 8));
  assert.equal(two.stats.bytes, two.maxBytes);
});
