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
      const bottles = rack?.children.filter(n => n.name === "Nitrous bottle") ?? [];
      assert.equal(bottles.length, layout === "pair" ? 2 : layout === "bottle" ? 1 : 0);
      if (layout === "pair") {
        const [a, b] = bottles.map(n => new Box3().setFromObject(n));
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

const { cargoFits, bottleInstalled } = await import("../src/vehicles/nitrousFits.ts");

test("cargo installs preserve all seats and release both meshes", () => {
  assert.equal(Object.keys(cargoFits).length, 21);
  assert.ok(cargoFits.timecar && cargoFits.enforcer && cargoFits.interceptor && cargoFits["stage-supra-1998"]);
  for (const model of Object.keys(cargoFits)) {
    const root = new Group();
    const seat = new Mesh();
    root.add(seat);
    assert.equal(bottleInstalled(model, "empty"), false);
    assert.equal(bottleInstalled(model, "pair"), false);
    assert.equal(bottleInstalled(model, "bottle"), true);
    const remove = fitCabin(root, model, [], "bottle");
    const bottle = root.getObjectByName("Nitrous bottle");
    const tray = root.getObjectByName("Removable bottle tray");
    assert.ok(seat.visible && bottle && tray);
    const bounds = new Box3().setFromObject(bottle);
    const support = new Box3().setFromObject(tray);
    assert.ok(Math.abs(bounds.min.y - support.max.y) < 1e-5);
    assert.ok(bounds.min.x > support.min.x && bounds.max.x < support.max.x);
    assert.ok(bounds.min.z > support.min.z && bounds.max.z < support.max.z);
    remove();
    assert.deepEqual(root.children, [seat]);
  }
});

test("unverified bodies and empty mounts cannot claim boost", () => {
  for (const id of ["supra-1998", "stage-city-bus", "unknown", "constructor"]) {
    assert.equal(bottleInstalled(id, "bottle", "blue-bottle"), false);
    assert.equal(fitCabin(new Group(), id, [], "bottle"), undefined);
  }
  assert.equal(bottleInstalled("brz", "seat", "blue-bottle"), true);
  assert.equal(bottleInstalled("brz", "seat", "factory"), false);
  assert.equal(bottleInstalled("mini", "pair"), true);
});

test("short colored bottles sit on the same plate and occupy less space",()=>{
  const root = new Group();
  const remove = fitCabin(root,"camaro",[],"bottle",{size:"Compact",color:"Crimson",mount:"Bronze"});
  const bottle = root.getObjectByName("Nitrous bottle");
  const tray = root.getObjectByName("Removable bottle tray");
  const bounds = new Box3().setFromObject(bottle);
  assert.ok(bounds.max.x-bounds.min.x<.34);
  assert.ok(Math.abs(bounds.min.y-new Box3().setFromObject(tray).max.y)<1e-5);
  const rgb = bottle.geometry.attributes.color;
  assert.ok(rgb.getX(0)>rgb.getZ(0));
  assert.equal(tray.material.color.getHex(),0xb47b45);
  remove();
  assert.equal(root.children.length,0);
});
