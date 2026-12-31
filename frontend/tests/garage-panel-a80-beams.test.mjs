import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Raycaster, SpotLight, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { applyHeadlightBeam } from "../src/vehicles/tools/headlightBeam.ts";
import { setSupra98BeamOrigin } from "../src/vehicles/tools/supra98Beam.ts";
import { reviewBeamMounts } from "../src/vehicles/tools/reviewLamps.ts";

const mounts = reviewBeamMounts.get("stage-supra-1998");
test("A80 main beams move both shadow cameras to the inner bowls and restore dipped aim", () => {
  assert.equal(mounts.length, 2);
  for (const scale of [1, 1.25]) for (const low of mounts) {
    const side = Math.sign(low[0]);
    const root = new Group(), lamp = new SpotLight(0xfff3dd, 1400, 78);
    root.rotation.set(.08, .6, .21);
    root.position.set(11, 2, -5);
    root.add(lamp, lamp.target);
    lamp.position.fromArray(low).multiplyScalar(scale);
    lamp.target.position.copy(lamp.position).add(new Vector3(side * .65, -1.2, 32));
    lamp.castShadow = true;
    applyHeadlightBeam(lamp, false, false);
    for (const mode of ["low", "high", "high", "off", "high", "low"]) {
      const high = mode === "high", on = mode !== "off";
      setSupra98BeamOrigin(lamp, low, high);
      applyHeadlightBeam(lamp, on, high);
      const mount = high ? [side < 0 ? -.330 : .344, .466, 1.747] : low;
      assert.deepEqual(lamp.position.toArray(), mount.map(n => n * scale));
      assert.equal(lamp.intensity, high ? 2520 : on ? 1400 : 0);
      assert.equal(lamp.distance, high ? 117 : 78);
      assert.equal(lamp.shadow.autoUpdate, on);
      root.updateMatrixWorld(true);
      lamp.shadow.updateMatrices(lamp);
      const camera = lamp.shadow.camera;
      const direction = new Vector3(side * .65, high ? .05 : -1.2, 32).normalize().applyQuaternion(root.quaternion);
      assert.ok(camera.position.distanceTo(lamp.getWorldPosition(new Vector3())) < 1e-9);
      assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(direction) < 1e-9);
    }
    lamp.dispose();
  }
});

test("A80 high-beam axes cross the clear covers, bulbs and innermost reflector centres", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("supra-1998"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Install A80");
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  for (const low of mounts) {
    const lamp = new SpotLight();
    lamp.position.fromArray(low);
    setSupra98BeamOrigin(lamp, low, true);
    const ray = new Raycaster(lamp.position, new Vector3(0, 0, -1));
    const [cover] = ray.intersectObject(scene.getObjectByName("stiv_r34_headlightglass_L"));
    const [bulb, bowl] = ray.intersectObject(scene.getObjectByName("head_light001_1"));
    assert.ok(Math.abs(cover.distance - .010) < .001);
    assert.ok(cover.distance < bulb.distance && bulb.distance < bowl.distance);
    assert.ok(Math.hypot(bulb.uv.x - .612, bulb.uv.y - .062) < .004);
    assert.ok(Math.hypot(bowl.uv.x - .146, bowl.uv.y - .135) < .004);
    lamp.dispose();
  }
});
