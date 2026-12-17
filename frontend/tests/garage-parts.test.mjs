import test from "node:test";
import { reduceTire, bufferBytes } from "../scripts/garage-tire-reduction.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Vector3 } from "three";
import { bottleProp, fitCargoProp, measureSlot, cargoSection, intersectingParts, brzCargoStudy } from "../scripts/garage-fittings.mjs";
import { inventory, parseGlb, scan } from "../scripts/garage-parts.mjs";
import { previewBrzWheelOnAe86 } from "../scripts/garage-ae86-fit.mjs";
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

test("inventory separates steering, wheels, exhaust and muffler assemblies", () => {
  const parts = inventory({
    nodes: ["SteeringWheel", "Steer_Wheel", "WHEEL_FL", "EXHAUST_MUFFLER", "TailPipe", "Body", "Mesh128_black1_0"]
      .map(name => ({ name, mesh: 0 })),
    meshes: [{ primitives: [{ indices: 0, material: 0 }] }],
    materials: [{ name: "Trim2.002", pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ extensions: { EXT_texture_webp: { source: 2 } } }],
    accessors: [{ count: 12 }],
  });
  assert.deepEqual(parts.map(p => p.kind), ["steeringWheel","steeringWheel","wheel","muffler","exhaust"]);
  assert.ok(parts.every(p => p.baseColorImage === 2));
});

test("intercooler inventory distinguishes cores, fittings and material-only matches", () => {
  const parts = inventory({
    nodes: [
      { name: "ENGINE_INTERCOOLER" }, { name: "FrontMountIntercooler", mesh: 0 },
      { name: "TMIC_Pipe", mesh: 0 }, { name: "SMIC_mount", mesh: 0 },
      { name: "Charge_Air_Cooler", mesh: 0 }, { name: "IntercoolerLogo", mesh: 0 },
      { name: "Bumper", mesh: 1 }, { name: "Radiator", mesh: 0 },
      { name: "OilCooler", mesh: 0 }, { name: "Cooler", mesh: 0 }, { name: "IC", mesh: 0 },
    ],
    meshes: [{ primitives: [{ indices: 0 }] }, { primitives: [{ indices: 0, material: 0 }] }],
    materials: [{ name: "intercooler" }], accessors: [{ count: 12 }],
  });
  assert.deepEqual(parts.map(p => [p.kind, p.role, p.layout]), [
    ["intercooler", "marker", "unknown"], ["intercooler", "core", "front"],
    ["intercooler", "pipe", "top"], ["intercooler", "mount", "side"],
    ["intercooler", "core", "unknown"], ["intercooler", "other", "unknown"],
    ["intercooler", "unconfirmed", "unknown"],
  ]);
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

test("BRZ steering wheel fits the AE86 rim with fixed column and removable single exhaust", async t => {
  const models = await loadCars(t, ["ae86","brz"]);
  if (!models) return;
  const [host, donor] = models;
  const [ae86, brz] = await Promise.all(["ae86","brz"].map(id =>
    scan(new URL("../public" + vehicleModelUrl(id), import.meta.url))));
  const steering = ae86.parts.find(p => p.kind === "steeringWheel");
  assert.deepEqual([steering.name, steering.triangles, steering.baseColorImage], ["SteeringWheel",14844,0]);
  const pipe = ae86.parts.find(p => p.kind === "exhaust");
  assert.deepEqual([pipe.material, pipe.triangles, pipe.evidence], ["Trim2.002",4300,"mesh island"]);
  const pieces = brz.parts.filter(p => p.kind === "steeringWheel");
  assert.deepEqual(pieces.map(p => p.triangles), [8,786,4913,null]);
  assert.equal(pieces.find(p => p.name === "STEERING_WHEEL").evidence, "anchor only");
  assert.equal(brz.parts.filter(p => p.kind === "muffler").length, 9);

  const pilot = previewBrzWheelOnAe86(donor, host);
  const { before, after, pivot, target, wheel, trim, exhaust } = pilot;
  assert.equal(pivot.children.length, 3);
  assert.ok(pivot.children.every(m => m.geometry === donor.getObjectByName(m.name).geometry));
  assert.equal(wheel.geometry.index.count / 3, 4288);
  assert.equal(after.triangles, before.triangles - 14844 + 4288 + 5707);
  const diameter = new Box3().setFromObject(pivot, true).getSize(new Vector3()).x;
  assert.ok(Math.abs(diameter - .34377) < .0001);
  assert.ok(target.center.distanceTo(new Vector3(-.396, .7565, .3157)) < .001);
  const boot = new Box3().setFromObject(wheel, true);
  const rim = pivot.children[2], point = new Vector3();
  const start = rim.localToWorld(rim.getVertexPosition(0, point)).clone();
  pivot.rotation.z = Math.PI / 2;
  pilot.root.updateMatrixWorld(true);
  const turned = rim.localToWorld(rim.getVertexPosition(0, point));
  assert.ok(start.distanceTo(turned) > .01);
  assert.ok(Math.abs(start.distanceTo(target.center) - turned.distanceTo(target.center)) < .0001);
  assert.deepEqual(new Box3().setFromObject(wheel, true), boot);
  assert.equal(exhaust.geometry.attributes.position.count, 2645);
  assert.ok(trim.geometry.index.array.every(index => index >= 2645), "No leftover exhaust faces");
  exhaust.visible = false;
  assert.equal(visibleParts(pilot.root).triangles, after.triangles - pipe.triangles);
  assert.deepEqual(visibleParts(host), before);
  console.log("BRZ wheel on AE86", { scale: pilot.scale, diameter, before, after });
  pilot.restore();
  assert.deepEqual(visibleParts(pilot.root), before);
  assert.equal(wheel.geometry, host.getObjectByName(wheel.name).geometry);
  assert.equal(trim.geometry, host.getObjectByName(trim.name).geometry);
  assert.ok(!exhaust.parent && !pivot.parent);
  assert.throws(() => previewBrzWheelOnAe86(host, host), /Unknown BRZ/);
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
