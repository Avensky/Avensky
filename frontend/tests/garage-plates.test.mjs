import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BoxGeometry, PlaneGeometry, BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { roadModels } from "../scripts/garage-parts.mjs";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { plateHolders, registrationFace, plateSizeMm, supportsLicensePlate } from "../src/vehicles/cosmetics/plateFits.ts";
import { mountLicensePlate, mountTrialPlate } from "../src/vehicles/cosmetics/licensePlate.ts";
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
        canvas, moveTo: noop, lineTo: noop, beginPath: noop, roundRect: noop, fillRect: noop, arc: noop, clearRect: noop,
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
  const factory = mountLicensePlate(group, "enforcer", {});
  assert.equal(calls.at(-1)[0], "AVENSKY");
  assert.equal(host.children.filter(o=>o.name==="registration-backing").length,2);
  factory.dispose();
  assert.equal(host.children.length,0);
  const original = host.material;
  const copy = group.clone();
  const plate = mountLicensePlate(group, "enforcer", { plateColor: "#202030" });
  assert.deepEqual(calls.at(-1), ["AVENSKY", "#163660"]);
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
  assert.equal(calls.at(-1)[0],"AVENSKY");
  plate.dispose();
  assert.equal(releases, 4);
  assert.equal(host.children.length, 0);
  assert.equal(host.material, original);
  assert.equal(copy.getObjectByName("custom-rear-plate"), separate);
  second.dispose();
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

test("every catalog mount uses one rigid size, including curved faces and the archive alias", t => {
  stubCanvas(t);
  assert.deepEqual(plateHolders("stage-supra-1998"),plateHolders("supra-1998"));
  for (const [model] of [...roadModels,["stage-supra-1998"]]) {
    const root=new Group();
    const holders=plateHolders(model);
    assert.ok(holders.length, model);
    for (const {mesh,vertices,indices} of holders) {
      const host=new Mesh(new BufferGeometry(),new MeshStandardMaterial());
      host.name=mesh;
      host.geometry.setAttribute("position",{count:vertices});
      host.geometry.setIndex({count:indices});
      root.add(host);
    }
    const registration=mountLicensePlate(root,model);
    for (const {faces} of holders) for (const face of faces) {
      const fit=registrationFace(face);
      const sign=Math.sign(face.z);
      const high=Math.max(0,...(face.profile??[]).map(n=>sign*n));
      assert.ok(sign*(fit.z-face.z)-high>2,model+" clears original face");
      const mesh=root.getObjectByName(sign<0?"custom-rear-plate":"custom-front-plate");
      const p=mesh.geometry.attributes.position;
      const corner=i=>new Vector3().fromBufferAttribute(p,i);
      assert.ok(Math.abs(corner(0).distanceTo(corner(1))*1000-304.8)<.001,model+" width");
      assert.ok(Math.abs(corner(0).distanceTo(corner(2))*1000-152.4)<.001,model+" height");
      assert.ok(mesh.parent.getObjectByName("registration-adapter"));
    }
    registration.dispose();
    for (const host of root.children) assert.equal(host.children.length,0);
  }
});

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
    if (model==="cx30") assert.ok(scene.getObjectByName("registration-spacer"));
    for (const holder of holders) for (const face of holder.faces) {
      const mesh = scene.getObjectByName(face.z < 0 ? "custom-rear-plate" : "custom-front-plate");
      assert.equal(mesh?.parent?.name, holder.mesh);
      checkFace(scene, mesh, model, registrationFace(face));
      const back = mesh.parent.children.find(o=>o.name==="registration-backing" &&
        Math.sign(new Box3().setFromObject(o,true).getCenter(new Vector3()).z)===Math.sign(face.z));
      assert.ok(back, "No backing on old registration");
      const p=mesh.geometry.attributes.position;
      const corner=i=>new Vector3().fromBufferAttribute(p,i);
      assert.ok(Math.abs(corner(0).distanceTo(corner(1))*1000-plateSizeMm.width)<.001);
      assert.ok(Math.abs(corner(0).distanceTo(corner(2))*1000-plateSizeMm.height)<.001);
    }
    mounted.dispose();
    assert.equal(scene.getObjectByName("custom-rear-plate"), undefined);
    assert.equal(scene.getObjectByName("registration-spacer"), undefined);
    batches.dispose();
  });
}

test("a transformed independent registration can be covered without altering a shared bumper or lamp", t=>{
  stubCanvas(t);
  const scene=new Group(), car=new Group(), hatch=new Group();
  scene.position.set(30,1,-2);
  scene.scale.setScalar(.64);
  scene.rotation.y=.45;
  scene.add(car);
  const body=new Mesh(new BoxGeometry(1.9,1.4,4),new MeshStandardMaterial());
  car.add(body,hatch);
  hatch.position.z=-2.02;
  hatch.rotation.x=.1;
  const donor=new Mesh(new PlaneGeometry(.51,.105),new MeshStandardMaterial({name:"ManufacturerPlateB_Material1"}));
  donor.rotation.y=Math.PI;
  hatch.add(donor);
  const original=donor.material;
  const cover=mountTrialPlate(car,"review-fixture");
  assert.ok(cover);
  const face=donor.getObjectByName("custom-rear-plate");
  assert.ok(face);
  assert.equal(donor.material,original);
  const p=face.geometry.attributes.position;
  const c=i=>new Vector3().fromBufferAttribute(p,i);
  assert.ok(Math.abs(c(0).distanceTo(c(1))-.3048)<1e-6);
  assert.ok(Math.abs(c(0).distanceTo(c(2))-.1524)<1e-6);
  assert.equal(body.children.length,0);
  cover.dispose();
  assert.equal(donor.children.length,0);
  for(const name of ["License Plate Lights","registration_plate_frame","plate_screw","brake_plate","plate background"]) {
    donor.material.name=name;
    assert.equal(mountTrialPlate(car,"review-fixture"),undefined);
  }
  donor.material.name="License Plate";
  const trim=new Mesh(new BoxGeometry(.04,.12,.1),new MeshStandardMaterial());
  trim.position.z=-2.05;car.add(trim);
  assert.equal(mountTrialPlate(car,"review-fixture"),undefined,"blocked plate");
  car.remove(trim);
  donor.material=[original,new MeshStandardMaterial()];
  assert.equal(mountTrialPlate(car,"review-fixture"),undefined,"shared primitive");
  donor.material=original;
  body.material.name="plate";
  donor.visible=false;
  assert.equal(mountTrialPlate(car,"review-fixture"),undefined,"entire body");
  donor.visible=true;
  assert.equal(mountTrialPlate(car,"brz"),undefined,"never override a topology mismatch");
});
