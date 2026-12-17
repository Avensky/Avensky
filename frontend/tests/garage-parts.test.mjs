import test from "node:test";
import { reduceTire, bufferBytes } from "../scripts/garage-tire-reduction.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Vector3 } from "three";
import { bottleProp, fitCargoProp, measureSlot, cargoSection, intersectingParts, brzCargoStudy } from "../scripts/garage-fittings.mjs";
import { inventory, parseGlb } from "../scripts/garage-parts.mjs";
import { previewAe86TiresOnBrz, visibleParts } from "../scripts/garage-tire-fit.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";

test("inventory distinguishes assemblies, markers and material slots", () => {
  const parts = inventory({
    nodes: [
      { name: "nitro_dummy_1" }, { name: "rollcage_a1", mesh: 0 },
      { name: "Mopar Snorkel", children: [3] }, { name: "Air inlet", mesh: 0 },
      { name: "Tire", mesh: 1 }, { name: "SeatBelt", mesh: 0 },
      { name: "Windshield_wiper", mesh: 0 }, { name: "Gauge", mesh: 0 },
    ],
    meshes: [{ primitives: [{ indices: 0 }] }, { primitives: [{ indices: 0 }, { indices: 0 }] }],
    accessors: [{ count: 48 }],
  });
  assert.deepEqual(parts.map(p => p.kind), ["bottle","cage","snorkel","tire","tire","gauge"]);
  assert.equal(parts[0].evidence, "anchor only");
  assert.equal(parts[1].triangles, 16);
  assert.equal(parts[2].evidence, "assembly");
  assert.equal(parts[3].evidence, "shared mesh");
  assert.throws(() => parseGlb(Buffer.from("version https://git-lfs.github.com/spec/v1")), /Git LFS/);
});

async function loadCars(t, ids) {
  const models = [];
  for (const id of ids) {
    const bytes = await readFile(new URL("../public" + vehicleModelUrl(id), import.meta.url));
    if (bytes.toString("ascii",0,4) !== "glTF") {
      if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + id);
      return t.skip("Install the original GLB for " + id + " to run this mesh test");
    }
    const gltf = parseGlb(bytes);
    const records = inventory(gltf);
    console.log(id, "inventory records", records.length);
    models.push((await loadVehicleGeometry(bytes)).scene);
  }
  return models;
}

test("Camaro seat groups have separate geometry", async t => {
  const models = await loadCars(t, ["camaro"]);
  if (!models) return;
  const [car] = models;
  car.updateMatrixWorld(true);
  const groups = ["SEATS","SEATS_2","SEATS_3"].map(name => measureSlot(car,name));
  console.log("Camaro seat components", JSON.stringify(groups));
  assert.deepEqual(groups.map(g => g?.faces),[966,248,481]);
});

test("BRZ seat and cage markers are empty and the tray clears the closed cargo space", async t => {
  const models = await loadCars(t, ["brz"]);
  if (!models) return;
  const [host] = models;
  host.updateMatrixWorld(true);
  for (const slot of ["SEAT_FRONT_LEFT","SEAT_FRONT_RIGHT","rollcage_a1","TRUNK","TRUNK_04"]) {
    const measured = measureSlot(host,slot);
    console.log("BRZ part", JSON.stringify(measured));
    assert.ok(measured, slot);
    if (measured.anchor) {
      assert.equal(measured.meshes, 0, slot);
      assert.equal(measured.faces, 0, slot);
    } else {
      assert.ok(measured.meshes > 0 && measured.faces > 0, slot);
    }
  }
  for (const name of ["SEAT_FRONT_LEFT","SEAT_FRONT_RIGHT","rollcage_a1"]) {
    assert.equal(measureSlot(host, name).anchor, true);
  }
  assert.ok(measureSlot(host,"TRUNK").faces > 0);
  const section = cargoSection(host,-1.77);
  for (const column of section) {
    assert.ok(column.some(([y,name]) => name === "BODY_CHASSIS" && Math.abs(y-.33)<.002));
    assert.ok(column.some(([y,name]) => name === "TRUNK" && y > .90));
  }
  const bay = new Box3(new Vector3(-.24,.446,-1.865),new Vector3(.24,.64,-1.675));
  assert.deepEqual(intersectingParts(host,bay),[]);
  const tray = brzCargoStudy(host);
  assert.ok(tray);
  assert.deepEqual(visibleParts(tray),{submissions:1,triangles:804});
  const inspection = host.clone(true);
  inspection.add(tray);
  inspection.updateMatrixWorld(true);
  const extents = new Box3().setFromObject(tray,true);
  console.log("BRZ tray and bottle", JSON.stringify(extents), JSON.stringify(section));
  assert.ok(extents.min.y > .30 && extents.min.y < .34 && extents.max.y < .64);
  assert.deepEqual(intersectingParts(inspection,bay),[tray.name]);
  assert.equal(brzCargoStudy(inspection), null, "Refuse an occupied trunk");
  tray.removeFromParent();
  assert.deepEqual(visibleParts(inspection),visibleParts(host));
  tray.geometry.dispose();
  tray.material.dispose();
});

test("AE86 tires fit all four BRZ envelopes while the original hubs and assets stay intact", async t => {
  const models = await loadCars(t, ["ae86","brz"]);
  if (!models) return;
  const [donor, host] = models;
  const pilot = previewAe86TiresOnBrz(donor,host);
  assert.equal(pilot.wheels.length, 4);
  assert.equal(pilot.after.submissions, pilot.before.submissions);
  assert.deepEqual(visibleParts(host), pilot.before);
  console.log("visible mesh groups and triangle counts", pilot.before, pilot.after);
  for (const { corner, replacement, from, stock, target, scale } of pilot.wheels) {
    const fit = new Box3().setFromObject(replacement, true);
    const error = Math.max(fit.min.distanceTo(target.min), fit.max.distanceTo(target.max));
    console.log(corner, "scale", scale.toArray(), "box error mm", error * 1000);
    assert.ok(error < .0001, corner);
    assert.equal(stock.visible, false);
    assert.equal(replacement.parent, stock.parent);
    assert.equal(replacement.geometry, from.geometry);
    assert.equal(replacement.material, from.material);
    assert.ok(host.getObjectByName(stock.name).visible);
  }
  const compact = [];
  let inputBytes = 0, outputBytes = 0;
  for (const { corner, replacement, from, target } of pilot.wheels) {
    const { reduced, relativeError } = await reduceTire(from.geometry);
    compact.push(reduced);
    inputBytes += bufferBytes(from.geometry);
    outputBytes += bufferBytes(reduced);
    replacement.geometry = reduced;
    const fit = new Box3().setFromObject(replacement, true);
    const error = Math.max(fit.min.distanceTo(target.min), fit.max.distanceTo(target.max));
    console.log(corner, "reduced triangles", reduced.index.count / 3,
      "relative simplifier error", relativeError, "box error mm", error * 1000);
    assert.ok(error < .003, "Neutral tire envelope deviates by 3 mm or more");
    assert.notEqual(reduced.index.array.buffer, from.geometry.index.array.buffer);
    for (const name of Object.keys(from.geometry.attributes)) {
      assert.equal(reduced.getAttribute(name).count, reduced.getAttribute("position").count);
      assert.equal(reduced.getAttribute(name).normalized, from.geometry.getAttribute(name).normalized);
    }
  }
  const lighter = visibleParts(pilot.root);
  console.log("compact model", lighter, "tire geometry bytes", inputBytes, "to", outputBytes);
  assert.equal(lighter.submissions, pilot.before.submissions);
  assert.ok(lighter.triangles < pilot.after.triangles);
  assert.ok(outputBytes < inputBytes);
  pilot.restore();
  for (const geometry of compact) geometry.dispose();
  assert.deepEqual(visibleParts(pilot.root), pilot.before);
  assert.ok(pilot.wheels.every(({ replacement, stock }) => !replacement.parent && stock.visible));
});

test("bottle fits a measured cargo box, rejects a short mount and shares buffers", () => {
  const source = bottleProp();
  const valid = new Box3(new Vector3(-.26,.3,-1.9), new Vector3(.26,.51,-1.65));
  const copy = fitCargoProp(source, valid, .3);
  assert.ok(copy);
  const raised = new Box3(new Vector3(-.24,.46,-1.86),new Vector3(.24,.64,-1.68));
  assert.equal(fitCargoProp(source,raised,.46),null, "180 mm leaves only 9 mm beside each strap");
  raised.min.z -= .005;
  raised.max.z += .005;
  assert.ok(fitCargoProp(source,raised,.46), "Exact contact on a raised tray");
  assert.equal(fitCargoProp(source,raised,.45999),null, "Reject a floor below the tray");
  const bounds = new Box3().setFromObject(copy,true);
  assert.ok(Math.abs(bounds.min.y - .3) < .00001);
  assert.equal(copy.geometry, source.geometry);
  assert.equal(copy.material, source.material);
  assert.equal(copy.material.map,null);
  assert.equal(visibleParts(copy).submissions,1);
  assert.equal(visibleParts(copy).triangles,768);
  assert.equal(fitCargoProp(source, valid, .4),null);
  valid.max.x = .10;
  assert.equal(fitCargoProp(source, valid, .3),null);
  assert.equal(source.position.length(),0);
  source.geometry.dispose();
  source.material.dispose();
});
