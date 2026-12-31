import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Group, MathUtils, Raycaster, SpotLight, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { ae86BeamPower, setAe86BeamOrigin } from "../src/vehicles/tools/ae86Beam.ts";
import { assembleAe86Parts } from "../src/vehicles/tools/ae86Parts.ts";
import { applyHeadlightBeam } from "../src/vehicles/tools/headlightBeam.ts";
import { AE_HINGE, lensProfiles } from "../src/vehicles/tools/roadLensData.ts";

const mounts = lensProfiles.ae86.mounts;
const axis = new Vector3(1, 0, 0), hinge = new Vector3(...AE_HINGE);

test("AE86 beams wait for clearance, then keep their pitch through a flash and reset", () => {
  assert.equal(mounts.length, 2);
  for (const mount of mounts) {
    const road = new Group(), light = new SpotLight(0xfff3dd, 1400, 78);
    road.position.set(14, 3, -7);
    road.rotation.set(.1, .52, -.03);
    road.add(light, light.target);
    light.castShadow = true;
    const spread = Math.sign(mount[0]) * .65;
    light.position.fromArray(mount);
    light.target.position.copy(light.position).add(new Vector3(spread, -1.2, 32));
    applyHeadlightBeam(light, false, false);
    for (const [degrees, high, on, intensity] of [
      [0,false,true,0], [20,true,true,0], [22,false,true,0], [36,false,true,700],
      [36,true,true,1260], [50,true,true,2520], [60,false,true,1400], [60,true,true,2520],
      [60,false,true,1400], [46,false,false,0], [0,false,false,0],
    ]) {
      const angle = -MathUtils.degToRad(degrees);
      setAe86BeamOrigin(light.position, mount, angle);
      const pane = new Vector3(...mount).sub(hinge).applyAxisAngle(axis, angle).add(hinge);
      const forward = new Vector3(0, 0, .025).applyAxisAngle(axis, angle + Math.PI / 3);
      assert.ok(light.position.distanceTo(pane.add(forward)) < 1e-9);
      applyHeadlightBeam(light, on, high, ae86BeamPower(angle));
      assert.ok(Math.abs(light.intensity - intensity) < 1e-9);
      assert.equal(light.distance, high ? 117 : 78);
      assert.equal(light.shadow.autoUpdate, intensity !== 0);
      assert.ok(light.visible && light.castShadow);
      road.updateMatrixWorld(true);
      light.shadow.updateMatrices(light);
      const aim = new Vector3(spread, high ? .05 : -1.2, 32).normalize().applyQuaternion(road.quaternion);
      assert.ok(light.shadow.camera.getWorldDirection(new Vector3()).distanceTo(aim) < 1e-9);
    }
    light.dispose();
  }
});

async function installed(id) {
  const file = new URL("../public/models/vehicles/land/sports-cars/" + id + "/model.glb", import.meta.url);
  const bytes = await readFile(file).catch(error => { if (error.code !== "ENOENT") throw error; });
  if (!bytes || bytes.toString("ascii", 0, 7) === "version") return;
  return (await loadVehicleGeometry(bytes)).scene;
}

test("AE86 road and workshop rays exit through the raised panes with both kits installed", async t => {
  const [body, mesa, pandem] = await Promise.all(["ae86","ae86-mesa","ae86-pandem"].map(installed));
  if (!body || !mesa || !pandem) return t.skip("Requires AE86 and both private parts packs");
  const rig = assembleAe86Parts({ mesa, pandem });
  t.after(() => rig.dispose());
  rig.choose({ae86_parts:{hood:"mesa",fogs:"mesa",arches:"pandem",skirts:"pandem",wing:"pandem"}});
  body.add(rig.root);
  const lid = body.getObjectByName("Headlights"), pane = body.getObjectByName("HeadlightLenses");
  lid.attach(pane);
  const point = new Vector3(), ray = new Raycaster();
  ray.far = .5;
  for (const degrees of [22,36,50,60]) {
    lid.rotation.x = -MathUtils.degToRad(degrees);
    body.updateMatrixWorld(true);
    for (const mount of mounts) {
      setAe86BeamOrigin(point, mount, lid.rotation.x);
      for (const [side, drop, distance] of [[.65,-1.2,32],[.65,.05,32],[.18,-.32,6],[.18,.05,6]]) {
        ray.set(point, new Vector3(Math.sign(point.x) * side, drop, distance).normalize());
        assert.equal(ray.intersectObject(body).length, 0, "beam blocked at " + degrees + " degrees");
      }
      if (degrees === 60) {
        ray.set(point, new Vector3(0,0,-1));
        const [face] = ray.intersectObject(pane);
        assert.ok(Math.abs(face.distance - .010) < .001);
      }
    }
  }
});
