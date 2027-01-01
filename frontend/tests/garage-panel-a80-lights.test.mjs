import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { reviewBeamMounts } from "../src/vehicles/tools/reviewLamps.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

test("A80 beams leave the middle projectors and all four rear chambers stay distinct", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra-1998"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Install A80");
  const { scene } = await loadVehicleGeometry(bytes);
  const id = "stage-supra-1998";
  const restore = prepareTrialSurfaces(id, scene);
  const lights = prepareReviewLampDraw(id, scene);
  t.after(() => { lights.dispose(); restore(); });
  scene.updateMatrixWorld(true);
  const mounts = reviewBeamMounts.get(id);
  assert.equal(mounts.length, 2);
  assert.ok(mounts[0][0] < 0 && mounts[1][0] > 0);
  for (const [x,y,z] of mounts) {
    const ray = new Raycaster(new Vector3(x,y,z), new Vector3(0,0,-1));
    const [glass] = ray.intersectObject(scene.getObjectByName("stiv_r34_headlightglass_L"));
    const [dish] = ray.intersectObject(scene.getObjectByName("head_light001_1"));
    assert.ok(glass.distance > .005 && glass.distance < .015);
    assert.ok(dish.distance > glass.distance && dish.point.z > 1.63);
    assert.ok(Math.hypot(dish.uv.x - .44, dish.uv.y - .70) < .004);

    // Sample the actual UV islands used for reverse, both red cups and turn.
    for (const [offset, height, u, v] of [
      [.205,.623,.89,.87], [.29,.623,.712,.11], [.378,.621,.712,.11], [.465,.617,.118,.88],
    ]) {
      ray.set(new Vector3(.00683 + Math.sign(x)*offset, height, -2), new Vector3(0,0,1));
      const [cover] = ray.intersectObject(scene.getObjectByName("tail_lights0001_1"));
      const [cell] = ray.intersectObject(scene.getObjectByName("tail_lights0001_2"));
      assert.ok(cover.distance < cell.distance);
      assert.ok(Math.hypot(cell.uv.x - u, cell.uv.y - v) < .014);
    }
  }
  assert.equal(lights.mesh.geometry.drawRange.count, 0, "no duplicate glow on the outer lens");
  for (const name of ["head_light001_1", "tail_lights0001_2", "body002_2", "bumper_f0001_2", "boot_ok001_3"]) {
    const m = scene.getObjectByName(name).material;
    assert.ok(m.depthWrite && !m.transparent && m.opacity === 1, name);
    const shader = { uniforms:{}, vertexShader:"#include <begin_vertex>", fragmentShader:"#include <lights_physical_fragment>" };
    m.onBeforeCompile(shader);
    const power = shader.uniforms.a80Power.value;
    lights.update(VehicleFlags.HEADLIGHTS | VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .2);
    assert.deepEqual(power.toArray(), [1,1,2,0]);
    lights.update(VehicleFlags.HEADLIGHTS | VehicleFlags.BLINKER_LEFT, SERVICE_BRAKE_LAMP, .7);
    assert.deepEqual(power.toArray(), [1,1,1,0]);
    lights.update(0,0);
    assert.deepEqual(power.toArray(), [0,0,0,0]);
  }
});
