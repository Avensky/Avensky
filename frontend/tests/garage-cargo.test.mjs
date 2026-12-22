import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BoxGeometry, Group, Mesh, Raycaster, Vector3 } from "three";
import { createServer } from "vite";
import { brzCargoStudy, brzCargoSweep, cargoSection, intersectingParts } from "../scripts/garage-fittings.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { BRZ_CARGO, mountGarageCargo, syncGarageCargo } from "../src/vehicles/cosmetics/garageCargo.ts";

test("a mid-swing obstruction fails the clearance check even when both endpoints clear", () => {
  const pivot = new Group(), lid = new Mesh(new BoxGeometry(.05, .05, .05));
  lid.name = "TRUNK";
  lid.position.y = 1;
  pivot.add(lid);
  const hinge = { part: "trunk", axis: "x", pivot, closed: 0, open: Math.PI / 2 };
  const cargo = new Mesh(new BoxGeometry(.06, .06, .06));
  cargo.position.set(0, Math.SQRT1_2, Math.SQRT1_2);
  for (const angle of [hinge.closed, hinge.open]) {
    pivot.rotation.x = angle;
    assert.deepEqual(intersectingParts(pivot, new Box3().setFromObject(cargo)), []);
  }
  assert.deepEqual(brzCargoSweep(hinge, cargo).hits, ["TRUNK"]);
  assert.equal(pivot.rotation.x, hinge.open);
});

test("closed or unsupported vehicles add no cargo without a fitted workshop rig", () => {
  const root = new Group();
  for (const [model, id] of [["brz"], ["brz", "factory"], ["ae86", "blue-bottle"], ["brz", "blue-bottle"]])
    assert.equal(mountGarageCargo(root, model, id), undefined);
  syncGarageCargo(root);
  assert.deepEqual(root.children, []);
});

test("BRZ cargo contacts the original floor, clears the rig, and releases only its own buffers", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("brz"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model brz");
    return t.skip("Install the original BRZ GLB to run the hinge sweep");
  }
  const { scene, animations } = await loadVehicleGeometry(bytes);
  const source = scene.getObjectByName("BODY_CHASSIS");
  const originalGeometry = source.geometry, originalMaterial = source.material;
  const study = brzCargoStudy(scene);
  assert.ok(study);
  t.after(() => { study.geometry.dispose(); study.material.dispose(); });
  const { z, xs, halfDepth } = BRZ_CARGO;
  const positions = study.geometry.attributes.position;
  const vertices = Array.from({ length: positions.count }, (_, i) => new Vector3().fromBufferAttribute(positions, i));
  for (const depth of [z - halfDepth, z + halfDepth]) {
    const columns = cargoSection(scene, depth, xs);
    columns.forEach((column, i) => {
      const [height, name] = column.filter(([y]) => y < .446).at(-1);
      const contact = new Vector3(xs[i], height, depth);
      assert.equal(name, "BODY_CHASSIS");
      assert.ok(vertices.some(v => v.distanceTo(contact) < .000001), "Foot corner misses its chassis contact");
    });
  }
  const altered = scene.clone(true);
  altered.getObjectByName("BODY_CHASSIS").position.y += .001;
  assert.equal(brzCargoStudy(altered), null, "Reject even a 1 mm floor change");

  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  t.after(() => vite.close());
  const { createVehiclePartRig, advanceVehiclePartRig } = await vite.ssrLoadModule("/src/game/preview/vehiclePartRig.ts");
  const { prepareVehicleVisual } = await vite.ssrLoadModule("/src/vehicles/tools/vehicleMaterials.ts");
  const { batchStaticVehicleMeshes } = await vite.ssrLoadModule("/src/vehicles/tools/staticVehicleBatches.ts");
  const visual = prepareVehicleVisual(scene, "brz"), root = visual.root;
  const hinges = createVehiclePartRig(root, "brz");
  const trunk = hinges.find(h => h.part === "trunk");
  assert.ok(trunk?.pivot.getObjectByName("TRUNK_04"));
  trunk.support = () => syncGarageCargo(root);
  const batches = batchStaticVehicleMeshes(root, { protectedObjects: hinges.map(h => h.pivot), animations });
  t.after(() => { batches.dispose(); visual.dispose(); });
  const initial = [...root.children];
  const release = mountGarageCargo(root, "brz", "blue-bottle");
  assert.equal(typeof release, "function");
  assert.equal(mountGarageCargo(root, "brz", "blue-bottle"), undefined);
  assert.equal(root.children.length, initial.length + 1);
  const mesh = root.getObjectByName(study.name);
  assert.ok(mesh.isMesh && !mesh.visible);
  assert.equal(mesh.geometry.index.count / 3, 804);
  assert.deepEqual(mesh.geometry.attributes.position.array, positions.array);
  assert.equal(mesh.material.map, null);
  assert.equal(mesh.material.transparent, false);
  assert.equal(mesh.geometry.groups.length, 0);
  const sweep = brzCargoSweep(trunk, mesh);
  assert.deepEqual(sweep, { samples: 145, degrees: 36, clearance: .01, hits: [] });
  console.log("BRZ trunk sweep", sweep);

  // A clear bay alone would not verify the bottle is visible behind the car.
  const from = new Vector3(0, 1.4, -3.5);
  const ray = new Raycaster(from, new Vector3(0, BRZ_CARGO.bottleY, z).sub(from).normalize());
  for (const opened of [true, false]) {
    advanceVehiclePartRig([trunk], { trunk: opened }, 1);
    root.updateMatrixWorld(true);
    const first = ray.intersectObject(root).find(hit => hit.object.visible);
    if (opened) assert.equal(first?.object.name, study.name);
    else assert.ok(first?.object.parent === trunk.pivot);
  }

  const body = root.getObjectByName("VEHICLE_ROOT");
  const relative = () => body.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  root.updateMatrixWorld(true);
  const neutral = relative();
  root.position.set(3, .1, -2);
  root.rotation.set(.12, .8, .04);
  root.scale.setScalar(.8);
  for (const opened of [true, false, true]) {
    for (let i = 0; i < 100; i++) {
      advanceVehiclePartRig([trunk], { trunk: opened }, 1 / 60);
      assert.equal(mesh.visible, trunk.angle !== trunk.closed);
    }
    assert.equal(trunk.angle, opened ? trunk.open : trunk.closed);
    root.updateMatrixWorld(true);
    assert.ok(relative().elements.every((v, i) => Math.abs(v - neutral.elements[i]) < 1e-10));
  }
  let disposed = 0;
  for (const owned of [mesh.geometry, mesh.material]) owned.addEventListener("dispose", () => disposed++);
  release();
  assert.deepEqual(root.children, initial);
  assert.equal(disposed, 2);
  batches.dispose();
  const next = mountGarageCargo(root, "brz", "blue-bottle");
  release(); // A stale release must leave the newer registration alone.
  assert.ok(root.getObjectByName(study.name).visible, "Mount on an already open unbatched car");
  assert.equal(disposed, 2);
  next();
  assert.equal(scene.getObjectByName(study.name), undefined);
  assert.equal(source.geometry, originalGeometry);
  assert.equal(source.material, originalMaterial);
  assert.ok(source.visible);
});

for (const [id, seat] of [["timecar",[-.411,-.12]], ["interceptor",[-.37,.12]], ["enforcer",[-.341,-.08]]]) {
  test(id + " cargo and cabin bottle clearance survey", async t => {
    const bytes = await readFile(new URL("../public" + vehicleModelUrl(id), import.meta.url));
    if (bytes.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") {
      return t.skip("Full vehicle GLB required");
    }
    const { inspectBottleSpace, inspectCradle } = await import("../scripts/garage-bottle-space.mjs");
    const { scene } = await loadVehicleGeometry(bytes);
    const report = inspectBottleSpace(scene, seat);
    if (id === "interceptor") {
      const { cargoFits, interceptorRise } = await import("../src/vehicles/nitrousFits.ts");
      const [z, floor] = cargoFits[id];
      const { sections, options, raised } = inspectCradle(scene, {z, floor, rise:interceptorRise});
      Object.assign(report, {sections, options, raised});
      console.log("INTERCEPTOR_TRAY", JSON.stringify(raised));
      assert.equal(raised.obstructions.length, 0, "Cradle touches other body geometry");
      assert.equal(raised.feet.length, 8);
      assert.ok(raised.feet.every(y => Math.abs(y - floor) < .008), "Every foot corner needs body contact");
      assert.ok(raised.cover.every(y => y > floor + interceptorRise + .2), "Bottle must sit below rear deck");
    }
    else {
      const { cargoFits } = await import("../src/vehicles/nitrousFits.ts");
      const [z, floor] = cargoFits[id];
      assert.ok(report.front.best.some(m => m.x === 0 && m.z === z && m.floor === floor),
        "Front tray must still have nine floor contacts, overhead cover and clear bottle volume");
    }
    for (const [area, value] of Object.entries(report)) {
      console.log("BOTTLE_SURVEY", id, area, JSON.stringify(value));
    }
    assert.ok(report.passenger.surfaces.length, "No cabin surfaces found at the passenger station");
  });
}
