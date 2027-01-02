import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Skeleton, SkinnedMesh } from "three";
import { createServer } from "vite";

test("the Ruffled tuck seats a re-equipped Village belt exactly like the built-in belt", async t => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }, appType: "custom", logLevel: "error",
  });
  t.after(() => vite.close());
  const { prepareWardrobeGarments } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarmentFit.ts");
  const { getWardrobeGarment } = await vite.ssrLoadModule("/src/game/characters/wardrobeGarments.ts");
  const original = [0, 1.13, -.1, .1, 1.12, 0, 0, 1.13, .15];
  const positions = mesh => Array.from(mesh.geometry.attributes.position.array);
  let reference;
  for (const mode of ["stock", "equipped", "removed", "different-corset", "no-skirt"]) {
    const root = new Group(), group = new Group(), skeleton = new Skeleton([new Bone()]);
    const part = name => {
      const g = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(original, 3));
      const mesh = new SkinnedMesh(g);
      mesh.name = name;
      mesh.bind(skeleton);
      return mesh;
    };
    const belt = part("ACC_BELT"), source = belt.geometry;
    root.add(part("BODY_OUTFIT_CUT"), belt);
    if (mode !== "no-skirt") root.add(part("CLOTH_BOTTOM_SKIRT"));
    const hem = part("CLOTH_CORSET_TUCKED");
    hem.userData.ruffledSourceFit = mode !== "different-corset";
    group.add(hem);
    const equipped = !["stock", "removed"].includes(mode);
    const pieces = equipped ? [{ item: getWardrobeGarment("village-belt"), scene: root }] : [];
    const fit = prepareWardrobeGarments(root, pieces, undefined, { group, apply() {} }, mode === "removed" ? ["belt"] : []);
    const active = equipped ? root.getObjectByName("wardrobe-village-belt").getObjectByName("ACC_BELT") : belt;
    let tucked, disposals = 0;
    const initial = positions(belt);
    for (const waist of ["over", "tucked", "over", "tucked"]) {
      fit.apply({ character: { id: "mara-vega" }, corset: { waist }, overEase: 0, appearance: { color: "original" }, outfit: { id: "village" } });
      if (equipped || mode === "removed") assert.equal(belt.visible, false);
      if (waist === "tucked" && (mode === "stock" || mode === "equipped")) {
        if (!reference) reference = positions(active);
        assert.deepEqual(positions(active), reference, mode);
        assert(reference[2] < initial[2], "the rear opens around the hem");
        assert.deepEqual(reference.slice(6), initial.slice(6), "front buckle stays put");
        if (!tucked) {
          tucked = active.geometry;
          tucked.addEventListener("dispose", () => ++disposals);
        }
        assert.equal(active.geometry, tucked);
      } else assert.equal(active.geometry, source, mode);
      assert.deepEqual(Array.from(source.attributes.position.array), initial);
      if (equipped) assert.equal(belt.geometry, source);
    }
    fit.dispose();
    assert.equal(active.geometry, source);
    assert.equal(disposals, tucked ? 1 : 0);
    for (const node of [...root.children, hem]) {
      node.geometry?.dispose();
      node.material?.dispose();
    }
    skeleton.dispose();
  }
});
