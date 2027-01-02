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

test("Village layers ease only a worn belt and restore its actor-owned fit after waist swaps", async t => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: "custom", logLevel: "error",
  });
  t.after(() => vite.close());
  const load = name => vite.ssrLoadModule("/src/game/characters/" + name + ".ts");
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
