import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { roadModels } from "../scripts/garage-parts.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { plateHolders, supportsLicensePlate } from "../src/vehicles/cosmetics/plateFits.ts";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { displayPlate, playerRegistration, STOCK_PLATE } from "../src/vehicles/cosmetics/plateStyle.ts";
import { batchStaticVehicleMeshes } from "../src/vehicles/tools/staticVehicleBatches.ts";

function stubCanvas(t) {
  const calls = [];
  const noop = () => {};
  const previous = globalThis.document;
  globalThis.document = {
    createElement(name) {
      assert.equal(name, "canvas");
      const canvas = {};
      canvas.getContext = () => ({
        canvas, beginPath: noop, roundRect: noop, fillRect: noop, arc: noop, clearRect: noop,
        clip: noop, fill: noop, stroke: noop, save: noop, restore: noop,
        createLinearGradient: () => ({ addColorStop: noop }),
        fillText(text) { calls.push([text, this.fillStyle]); },
      });
      return canvas;
    },
  };
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
  return calls;
}

test("registration edits reuse one canvas per car, follow lights and restore untouched source materials", t => {
  const calls = stubCanvas(t);
  const group = new Group();
  const host = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  host.name = "Mesh020_6";
  group.add(host);
  assert.equal(mountLicensePlate(group, "enforcer", { plateText: "AV1" }), undefined, "unverified topology");
  host.geometry.setAttribute("position", { count: 229 });
  host.geometry.setIndex({ count: 687 });
  assert.equal(mountLicensePlate(group, "tank", { plateText: "AV1" }), undefined);
  assert.equal(calls.length, 0);
  const issued = mountLicensePlate(group, "enforcer", {});
  assert.deepEqual(calls.at(-1), ["SD 748", "#163660"]);
  assert.equal(host.children.length, 2);
  issued.dispose();
  const original = host.material;
  const copy = group.clone();
  const plate = mountLicensePlate(group, "enforcer", { plateColor: "#202030" });
  assert.deepEqual(calls.at(-1), ["SD 748", "#163660"]);
  const [rear, front] = host.children;
  const material = rear.material, map = material.map, version = map.version;
  assert.equal(front.material, material);
  assert.equal(plate.update({ plateText: "AV 32-A", plateInk: "#fab123" }), true);
  assert.deepEqual(calls.at(-1), ["AV 32-A", "#fab123"]);
  assert.equal(rear.material.map, map);
  assert.ok(map.version > version);
  const second = mountLicensePlate(copy, "enforcer", { plateText: "AV2" });
  const separate = copy.getObjectByName("custom-rear-plate");
  assert.notEqual(separate.material.map, map);
  plate.setNight(true);
  assert.equal(material.emissiveMap, map);
  assert.equal(material.emissiveIntensity, .42);
  assert.equal(separate.material.emissiveIntensity, 0);
  plate.setNight(false);
  assert.equal(material.emissiveIntensity, 0);
  let releases = 0;
  for (const resource of [rear.geometry, front.geometry, map, material]) {
    resource.addEventListener("dispose", () => releases++);
  }
  assert.equal(plate.update({}), true);
  assert.deepEqual(calls.at(-1), ["SD 748", "#163660"]);
  plate.dispose();
  assert.equal(releases, 4);
  assert.equal(host.children.length, 0);
  assert.equal(host.material, original);
  assert.equal(copy.getObjectByName("custom-rear-plate"), separate);
  second.dispose();
});

test("garage plates keep neutral fill through a lamp cycle and live edits without lighting road plates", t => {
  const calls = stubCanvas(t);
  for (const model of ["supra", "supra-1998", "skyline34", "enforcer"]) {
    const root = new Group();
    const [{ mesh, vertices, indices, faces }] = plateHolders(model);
    const host = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
    host.name = mesh;
    host.geometry.setAttribute("position", { count: vertices });
    host.geometry.setIndex({ count: indices });
    if (model === "supra") host.rotation.x = Math.PI / 2;
    root.add(host);
    const issued = displayPlate(STOCK_PLATE, playerRegistration());
    const plate = mountLicensePlate(root, model, issued, false, "garage");
    assert.deepEqual(calls.at(-1), ["PLAYER", STOCK_PLATE.plateInk]);
    const material = host.children[0].material;
    const fill = material.emissiveIntensity;
    assert.ok(fill > 0 && fill < .42, model);
    assert.equal(material.emissiveMap, material.map);
    root.updateMatrixWorld(true);
    for (const face of faces) {
      const sign = Math.sign(face.z);
      const ray = new Raycaster(new Vector3(face.x / 1000, face.y / 1000, face.z / 1000 + sign * .5),
        new Vector3(0, 0, -sign));
      const [hit] = ray.intersectObjects(host.children);
      assert.ok(hit && Math.abs(hit.distance - .5) < .00001, model + " outward face at the holder");
      assert.equal(hit.object.material, material);
    }
    plate.setNight(true);
    assert.equal(material.emissiveIntensity, .42);
    assert.equal(material.emissive.getHex(), 0xfff1cd);
    assert.ok(plate.update({ plateText: "A12", plateInk: "#e0d0c0", plateColor: "#202830" }));
    assert.deepEqual(calls.at(-1), ["A12", "#e0d0c0"]);
    plate.setNight(false);
    assert.equal(material.emissiveIntensity, fill);
    assert.equal(material.emissive.getHex(), 0xffffff);
    plate.dispose();
    const road = mountLicensePlate(root, model, issued);
    assert.equal(host.children[0].material.emissiveIntensity, 0);
    road.dispose();
  }
});

// Shoot through the whole car, not just the plate, so an opaque bumper or
// old decal sitting in front of the registration fails the check.
function checkFace(root, mesh, model, face) {
  const sign = Math.sign(face.z);
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -sign), 0, .7);
  const region = new Box3().setFromObject(mesh, true).expandByScalar(.005);
  if (sign < 0) region.min.z -= .5; else region.max.z += .5;
  const targets = [];
  root.traverseVisible(o => {
    if (o.isMesh && region.intersectsBox(new Box3().setFromObject(o, true))) targets.push(o);
  });
  for (const x of [-.46, -.25, 0, .25, .46]) for (const y of [-.44, 0, .44]) {
    ray.ray.origin.set((face.x + sign * x * face.width) / 1000, (face.y + y * face.height) / 1000,
      face.z / 1000 + sign * .5);
    const hits = ray.intersectObjects(targets, false);
    const label = model + " " + mesh.name + " " + x + "," + y;
    assert.equal(hits[0]?.object.name, mesh.name, label);
    assert.ok(Math.abs(hits[0].uv.x - .5 - x) < .002, label + " horizontal orientation");
    assert.ok(Math.abs(hits[0].uv.y - .5 - y) < .002, label + " vertical orientation");
    const source = hits.find(h => h.object !== mesh);
    assert.ok(source && source.distance - hits[0].distance < .016, label + " flush mounting");
  }
}

for (const [model, path] of roadModels) {
  test(model + " registration covers its real mount after batching", async t => {
    const bytes = await readFile(path);
    if (bytes.toString("ascii", 0, 4) !== "glTF") {
      if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + model);
      return t.skip("Hydrate the original road model to test plate placement");
    }
    assert.ok(supportsLicensePlate(model));
    stubCanvas(t);
    const { scene } = await loadVehicleGeometry(bytes);
    const holders = plateHolders(model);
    const batches = batchStaticVehicleMeshes(scene, { protectedNames: holders.map(h => h.mesh) });
    const mounted = mountLicensePlate(scene, model, { plateText: "AV-92021" });
    assert.ok(mounted);
    scene.updateMatrixWorld(true);
    assert.ok(scene.getObjectByName("custom-rear-plate"));
    for (const holder of holders) for (const face of holder.faces) {
      const mesh = scene.getObjectByName(face.z < 0 ? "custom-rear-plate" : "custom-front-plate");
      assert.equal(mesh?.parent?.name, holder.mesh);
      checkFace(scene, mesh, model, face);
    }
    mounted.dispose();
    assert.equal(scene.getObjectByName("custom-rear-plate"), undefined);
    batches.dispose();
  });
}
