import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Mesh, Raycaster, Vector3 } from "three";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { mountWorkshopPaint, panelSurface } from "../src/vehicles/cosmetics/panelFinish.ts";
import { prepareCabinTrim } from "../src/vehicles/cockpit/cabinTrim.ts";
import { heroAppearanceForSave } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { fitSierraCab } from "../src/vehicles/cosmetics/sierraCab.ts";

const geometry = (root, name) => root.getObjectByName(name).geometry;
const active = g => g.index.array.subarray(g.drawRange.start,
  Math.min(g.index.count, g.drawRange.start + g.drawRange.count));
const at = (g, i) => new Vector3().fromBufferAttribute(g.attributes.position, i);
const close = (actual, wanted) => assert.ok(Math.abs(actual - wanted) < .0001,
  `Expected ${wanted} m, measured ${actual} m`);

test("Sierra single cab moves the back wall and extends the bed on the original running gear", async t => {
  const path = new URL("../public" + vehicleModelUrl("sierra"), import.meta.url);
  const bytes = await readFile(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Hydrate the Sierra model");
  assert.equal(bytes?.toString("ascii",0,4), "glTF");
  const { scene } = await loadVehicleGeometry(bytes);
  const truck = scene.clone(true), stock = new Map(), slots = new Map();
  truck.traverse(node => {
    if (node.isMesh) stock.set(node, [node.geometry, node.material]);
    if (/^(WHEEL|CALIPER|SPIN)_(FL|FR|RL|RR)$/.test(node.name))
      slots.set(node, [node.parent, node.position.clone(), node.quaternion.clone()]);
  });
  const restore = fitSierraCab(truck);
  assert.equal(typeof restore, "function");
  const changed = [...stock].filter(([node,[original]]) => node.geometry !== original);
  let disposed = 0;
  for (const [node,[original,material]] of changed) {
    const g = node.geometry, p = g.attributes.position;
    g.addEventListener("dispose", () => disposed++);
    assert.ok(node.material === material, node.name);
    assert.ok(g.index !== original.index && p !== original.attributes.position, node.name);
    assert.equal(p.count, original.attributes.position.count, node.name);
    assert.equal(g.index.count, original.index.count, node.name);
    assert.equal(active(g).length % 3, 0, node.name);
    for (const i of active(g)) {
      assert.ok(i < p.count && Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), node.name);
    }
  }
  for (const [slot,[parent,position,quaternion]] of slots) {
    assert.ok(slot.parent === parent && position.equals(slot.position) && quaternion.equals(slot.quaternion), slot.name);
  }
  for (const side of ["L","R"]) {
    const front = truck.getObjectByName("WHEEL_F" + side), rear = truck.getObjectByName("WHEEL_R" + side);
    close(front.position.z - rear.position.z, 3.70882);
    for (const hub of [front,rear]) hub.traverse(node => {
      if (node.isMesh) assert.ok(node.geometry === stock.get(node)[0]);
    });
  }

  // The rear glass and high stop travel together. No shift to the windshield or tail lamps.
  function moved(name, select, count) {
    const before = geometry(scene,name), after = geometry(truck,name);
    let total = 0;
    for (const i of new Set(active(after))) {
      const target = at(before,i);
      if (select(target)) { target.z += .84; total++; }
      close(target.distanceTo(at(after,i)), 0);
    }
    assert.equal(total, count, name);
  }
  moved("GLASS_GEO", v => v.z < -.8, 135);
  moved("LAMPS_GEO_4", v => v.y > .73, 223);
  assert.equal(new Set(active(geometry(truck,"GLASS_GEO"))).size, 760);
  const seats = geometry(truck,"INTERIOR_GEO_4"), crewSeats = geometry(scene,"INTERIOR_GEO_4");
  const cushions = new Set(active(seats));
  assert.equal(cushions.size, 170);
  for (const i of cushions) {
    assert.ok(at(seats,i).z > .39);
    assert.ok(at(seats,i).equals(at(crewSeats,i)));
  }
  assert.ok([...cushions].some(i => at(seats,i).x > .5) && [...cushions].some(i => at(seats,i).x < -.5));

  const body = geometry(truck,"BODYWORK_GEO"), crew = geometry(scene,"BODYWORK_GEO");
  const liner = geometry(truck,"TRIM_GEO_3"), oldLiner = geometry(scene,"TRIM_GEO_3");
  // From the forward bed rail and centre bulkhead to the original tailgate.
  close(at(body,5179).z - at(crew,5179).z, .84);
  close(at(liner,33152).z - at(oldLiner,33152).z, .84);
  close(at(body,5291).z, -2.78369);
  close(at(liner,17664).z, at(oldLiner,17664).z);
  close(at(crew,5179).z, -.8396);
  assert.ok(active(body).includes(5179) && active(body).includes(5291));
  // A front-facing skin on each side must bridge the cab return and door jamb.
  const shell = new Mesh(body);
  for (const sign of [-1,1]) for (const y of [-.45,-.1,.12,.37,.62,.77]) {
    const ray = new Raycaster(new Vector3(2*sign,y,.18), new Vector3(-sign,0,0), 0, 1.4);
    const hit = ray.intersectObject(shell,false)[0];
    assert.ok(hit && hit.face.normal.x * sign > .65, `Open cab at y=${y}, side=${sign}`);
  }
  shell.material.dispose();

  restore();
  restore();
  assert.equal(disposed, changed.length);
  for (const [node,[original,material]] of stock)
    assert.ok(node.geometry === original && node.material === material, node.name);
  assert.equal(new Set(active(geometry(truck,"GLASS_GEO"))).size, 954);

  // Live play installs the hood and body before extracting the steering
  // and mirror assemblies. A geometry swap must preserve their source slots.
  const paint = mountWorkshopPaint(truck, "sierra");
  const shellMesh = truck.getObjectByName("BODYWORK_GEO");
  const both = { roofStyle:"single-cab", hoodShell:"cowl", hoodVents:"louvers", trailKit:"baja" };
  const saved = heroAppearanceForSave(both,"sierra");
  assert.equal(saved.roofStyle, "single-cab");
  assert.equal(saved.trailKit, "baja");
  assert.ok(!("roofStyle" in heroAppearanceForSave(both,"camaro")));
  assert.ok(!("roofStyle" in heroAppearanceForSave(both,"review-sierra-2500-hd-double-cab")));
  for (const roofStyle of ["factory","single-cab","factory","single-cab"]) {
    await paint.update({...saved,roofStyle});
    const single = roofStyle === "single-cab";
    const current = shellMesh.geometry;
    assert.equal(panelSurface(shellMesh,"sierra"),"both");
    close(at(current,5179).z - at(crew,5179).z, single ? .84 : 0);
    assert.equal(shellMesh.children.filter(child => child.name === "Hood inserts").length,1);
    assert.ok(shellMesh.getObjectByName("Hood inserts").children.length > 12);
    const cabin = prepareCabinTrim(truck,"sierra");
    assert.equal(cabin.steering,true);
    assert.equal(truck.getObjectByName("garage-steering-wheel").children.length,8);
    assert.deepEqual([...cabin.sides].sort(),["center","left","right"]);
    cabin.dispose();
    await paint.update({roofStyle});
    assert.ok(!shellMesh.getObjectByName("Hood inserts"));
    close(at(shellMesh.geometry,5179).z - at(crew,5179).z, single ? .84 : 0);
  }
  paint.dispose();
  for (const [node,[original]] of stock) assert.ok(node.geometry === original,node.name);

  // Same counts, different donor. Refuse the whole edit before touching any mesh.
  const wrong = truck.getObjectByName("BODYWORK_GEO");
  wrong.geometry = crew.clone();
  wrong.geometry.attributes.position.setZ(0, .91);
  assert.equal(fitSierraCab(truck), undefined);
  for (const [node,[original]] of stock) if (node !== wrong) assert.ok(node.geometry === original, node.name);
  wrong.geometry.dispose();
});
