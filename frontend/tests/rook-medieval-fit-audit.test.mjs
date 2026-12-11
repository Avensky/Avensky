import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BoxGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from "three";
import { createServer } from "vite";

function createPart(root, pelvis, name, dimensions, midpoint, divisions, userData) {
  const geo = new BoxGeometry(...dimensions, ...divisions);
  geo.translate(0, midpoint, 0);
  const count = geo.getAttribute("position").count;
  geo.setAttribute("skinIndex", new Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 === 0 ? 0 : 0), 4));
  geo.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => i % 4 === 0 ? 1 : 0), 4));
  const mesh = new SkinnedMesh(geo, new MeshStandardMaterial());
  mesh.name = name;
  mesh.userData = userData;
  root.add(mesh);
  mesh.bind(new Skeleton([pelvis]));
  return mesh;
}

test("medieval fit report measures posed garments against Rook's own head and chest bands, without modifying geometry", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
  });
  try {
    const { inspectRookMedievalFit } =
      await vite.ssrLoadModule("/src/game/characters/rookMedievalFitAudit.ts");
    const root = new Group();
    const pelvis = new Bone(); pelvis.name = "pelvis"; root.add(pelvis);
    const head = new Bone(); head.name = "head"; head.position.y = 1.62; root.add(head);
    const spine = new Bone(); spine.name = "spine_02"; spine.position.y = 1.12; root.add(spine);
    root.updateMatrixWorld(true);
    createPart(root, pelvis, "Rook body", [.5, 1.8, .35], .9, [8, 28, 8], { bodyPart: true });
    const hood = createPart(root, pelvis, "hood", [1.4, .5, .65], 1.6, [8, 12, 8],
      { rookLayerId: "rook-medieval:hood-01-vol-2" });
    const top = createPart(root, pelvis, "gambeson", [.72, .9, .44], 1.08, [8, 16, 8],
      { rookLayerId: "rook-medieval:gambeson-01" });
    const state = { slots: { top: "rook-medieval:gambeson-01", mantle: "rook-medieval:hood-01-vol-2" } };
    const priorHood = hood.geometry.getAttribute("position").array.slice();
    const priorTop = top.geometry.getAttribute("position").array.slice();
    const result = inspectRookMedievalFit(root, state);
    assert.deepEqual(result.map(x => x.id), [state.slots.top, state.slots.mantle]);
    assert.equal(result[0].kind, "top");
    assert.equal(result[1].kind, "hood");
    assert.ok(result[0].bodyWidth > 0 && result[1].bodyWidth > 0);
    assert.ok(result[1].widthRatio > result[0].widthRatio);
    assert.match(result[1].review.join(" "), /oversized silhouette/);
    assert.deepEqual(hood.geometry.getAttribute("position").array, priorHood);
    assert.deepEqual(top.geometry.getAttribute("position").array, priorTop);
    hood.scale.x = .55;
    const narrower = inspectRookMedievalFit(root, state);
    assert.ok(narrower[1].widthRatio < result[1].widthRatio);
    assert.equal(narrower[1].review.some(note => note.includes("oversized")), false);
    const absent = inspectRookMedievalFit(root, { slots: { top: "rook-medieval:outfit-05" } });
    assert.match(absent[0].review.join(" "), /no attached/);
  } finally { await vite.close(); }
});
