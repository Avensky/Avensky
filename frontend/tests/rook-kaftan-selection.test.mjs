import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, MeshStandardMaterial, SkinnedMesh } from "three";
import { createServer } from "vite";

function part(name) {
  const mesh = new SkinnedMesh(new BoxGeometry(.2, .2, .2), new MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

test("Rook selects each kaftan's fabric, trim, and buckle as ONE garment, not only its tagged buckle", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
  });
  try {
    const { layerMeshes } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeLayers.ts");
    const { getRookLayer } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    for (let n = 1; n <= 5; n++) {
      const slug = "kaftan-0" + n;
      const item = getRookLayer("rook-medieval:" + slug);
      assert.equal(item.meshPiece, slug);
      const scene = new Group();
      const contract = new Group();
      contract.name = "RookLayer";
      contract.userData.characterId = "jules-okafor";
      scene.add(contract);
      const cloth = new Group(), metal = new Group();
      contract.add(cloth, metal);
      cloth.add(part("Kaftan_Body_Fabric"), part("Kaftan_Body_Trim"));
      metal.userData = { rookLayer: slug, nativeRig: "rook-dorian-v1" };
      metal.add(part("Kaftan_Buckle"));
      const unrelated = part("Separate_Belt");
      unrelated.userData.rookLayer = "belt-" + slug;
      contract.add(unrelated);
      const body = part("Body");
      body.userData.bodyPart = true;
      contract.add(body);
      assert.deepEqual(layerMeshes(scene, item, false).map(mesh => mesh.name).sort(),
        ["Kaftan_Body_Fabric", "Kaftan_Body_Trim", "Kaftan_Buckle"].sort(),
        "all submeshes of " + slug + " must share selection owner");
      // The separately authored belt item cannot consume any body parts.
      const belt = getRookLayer("rook-medieval:belt-" + slug);
      assert.deepEqual(layerMeshes(scene, belt, false).map(mesh => mesh.name), [],
        "belt selection should come from its separately loaded GLB");
      scene.traverse(node => {
        if (node instanceof SkinnedMesh) { node.geometry.dispose(); node.material.dispose(); }
      });
    }
  } finally { await vite.close(); }
});

test("untagged meshes remain excluded for unrelated medieval assets and incomplete Rook contracts", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error",
  });
  try {
    const { layerMeshes } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeLayers.ts");
    const { getRookLayer } = await vite.ssrLoadModule("/src/game/characters/rookWardrobeValidation.ts");
    const scene = new Group(), root = new Group();
    root.name = "RookLayer"; root.userData.characterId = "different-character"; scene.add(root);
    root.add(part("UntaggedFabric"));
    const kaftan = getRookLayer("rook-medieval:kaftan-01");
    assert.equal(layerMeshes(scene, kaftan, false).length, 0);
    root.userData.characterId = "jules-okafor";
    assert.equal(layerMeshes(scene, getRookLayer("rook-medieval:shirt-01"), false).length, 0);
  } finally { await vite.close(); }
});
