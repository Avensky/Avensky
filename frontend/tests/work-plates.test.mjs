import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Group, Vector3 } from "three";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { trialPlateMounts } from "../src/vehicles/cosmetics/trialPlateFit.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { cargoEquipment } from "../src/vehicles/tools/cargoEquipment.ts";
import { serviceEquipment } from "../src/vehicles/tools/serviceEquipment.ts";

test("unverified work shells cannot borrow a plate", () => {
  for (const id of ["stage-heavy-truck-02","stage-garbage-truck","stage-tatra-815","stage-van","review-sprinter-2006"])
    assert.deepEqual(trialPlateMounts(new Group(),id),[]);
});

function canvas(t) {
  const before = globalThis.document;
  const no = () => {};
  globalThis.document = { createElement() {
    const canvas = {};
    canvas.getContext = () => ({ canvas, clearRect:no, save:no, restore:no, beginPath:no,
      roundRect:no, clip:no, fillRect:no, stroke:no, arc:no, fill:no, fillText:no,
      createLinearGradient:() => ({addColorStop:no}) });
    return canvas;
  }};
  t.after(() => { if (before) globalThis.document = before; else delete globalThis.document; });
}

const dir = process.env.AVENSKY_WORK_MODEL_DIR;
for (const [model,file,moves] of [
  ["stage-garbage-truck",dir && join(dir,"garbage-truck.glb"),false],
  ["stage-heavy-truck-02",process.env.AVENSKY_AUTO_TRANSPORTER_GLB,false],
  ["stage-van",process.env.AVENSKY_WORK_VAN_GLB,true],
  ["review-sprinter-2006",process.env.AVENSKY_SPRINTER_GLB,true],
]) test(model+" keeps a replacement registration attached through deployment and cleanup", {skip:!file}, async t=>{
  canvas(t);
  const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene} = await loadVehicleGeometry(await readFile(file));
  const restore = prepareTrialSurfaces(model,scene);
  const rig = cargoEquipment(model,scene) ?? serviceEquipment(model,scene);
  const mount = text => mountLicensePlate(scene,model,{plateText:text},true);
  const center = () => {
    scene.updateMatrixWorld(true);
    const plate = scene.getObjectByName("custom-rear-plate");
    plate.geometry.computeBoundingBox();
    return plate.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(plate.matrixWorld);
  };
  const plate = mount("CITY 1"), home = center();
  assert.ok(plate && rig);
  const sweep = [];
  for (let i=0; i<=255; i++) {
    rig.set(i/255);
    const here = center();
    assert.ok(Number.isFinite(here.x) && (!i || here.distanceTo(sweep[i-1])<.025));
    if (!moves) assert.ok(here.distanceTo(home)<.00001);
    sweep.push(here);
  }
  const far = center();
  if (moves) assert.ok(far.distanceTo(home)>.45);
  plate.dispose();
  const replacement = mount("CITY 2");
  assert.ok(replacement && center().distanceTo(far)<.00001);
  for (let i=255; i>=0; i--) {
    rig.set(i/255);
    assert.ok(center().distanceTo(sweep[i])<.00001);
  }
  rig.reset();
  assert.ok(center().distanceTo(home)<.00001);
  rig.set(.75);
  replacement.dispose();
  rig.reset();
  assert.equal(scene.getObjectByName("custom-rear-plate"),undefined);
  assert.equal(scene.getObjectByName("custom-front-plate"),undefined);
  restore();
});
