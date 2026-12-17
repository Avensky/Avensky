import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { Group, Mesh, Box3 } from "three";

const hooks = registerHooks({
  resolve(id, context, next) {
    return next(id.endsWith("/garageCargo") ? id + ".ts" : id, context);
  },
});
const { cabinSeatMeshes, fitCabin } = await import("../src/game/preview/cabinMount.ts");
hooks.deregister();

// Use the actual GLB primitive inventory, without decoding textures in Node.
function inventory(path) {
  const bytes = readFileSync(new URL("../public/models/vehicles/land/" + path + "/model.glb", import.meta.url));
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const root = new Group();
  for (const node of gltf.nodes) {
    for (const p of gltf.meshes[node.mesh]?.primitives ?? []) {
      const mesh = new Mesh();
      mesh.name = node.name;
      mesh.material.name = gltf.materials[p.material]?.name ?? "";
      root.add(mesh);
    }
  }
  return root;
}

for (const [model, path, count] of [["brz", "sports-cars/brz", 8], ["mini", "compact-cars/mini", 1]]) {
  test(model + " restores the original seats and removes all bottle parts", () => {
    const root = inventory(path);
    const seats = cabinSeatMeshes(root, model);
    assert.equal(seats.length, count);
    const original = [...root.children];
    const materials = seats.map(s => s.material);
    for (const layout of ["pair", "bottle", "empty", "seat", "pair"]) {
      const release = fitCabin(root, model, seats, layout);
      for (const mesh of original) assert.equal(mesh.visible, layout === "seat" || !seats.includes(mesh));
      const rack = root.getObjectByName("garage-cabin-nitrous");
      assert.equal(rack?.children.length ?? 0, layout === "pair" ? 2 : layout === "bottle" ? 1 : 0);
      if (layout === "pair") {
        const [a, b] = rack.children.map(n => new Box3().setFromObject(n));
        assert.equal(a.intersectsBox(b), false);
      }
      release?.();
      assert.equal(root.children.length, original.length);
      assert.ok(original.every(mesh => mesh.visible));
      seats.forEach((mesh, i) => assert.equal(mesh.material, materials[i]));
    }
    root.remove(seats[0]);
    assert.deepEqual(cabinSeatMeshes(root, model), []);
  });
}
