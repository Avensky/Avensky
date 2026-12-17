import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Matrix4, Raycaster, Vector3 } from "three";
import { createGarageSunlight } from "../src/game/preview/garageSunlight.ts";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";

test("each shaft follows its own shutter and the daylight never blocks the drive lane", () => {
  const sunlight = createGarageSunlight();
  try {
    const { root } = sunlight;
    const beams = GARAGE_BAY_DOORS.map((_, i) => root.getObjectByName("garage-shutter-light-" + i));
    const sky = root.getObjectByName("garage-distant-haze");
    const glare = root.getObjectByName("garage-sun-glare");
    assert.ok(glare.material.depthTest && !glare.material.depthWrite);
    const palms = root.getObjectByName("garage-backlit-palms");
    assert(palms.isInstancedMesh && palms.count > 1, "one batch of real fronds");
    palms.geometry.computeBoundingBox();
    const matrix = new Matrix4();
    for (let i = 0; i < palms.count; i++) {
      palms.getMatrixAt(i, matrix);
      const box = new Box3().copy(palms.geometry.boundingBox).applyMatrix4(matrix);
      assert(box.min.z > 17.85 && box.max.z < sky.position.z, "palms stay between the drive limit and the sky");
    }
    assert.equal(root.visible, false);
    assert.ok(sky.position.z > 17.85, "the haze is beyond the apron limit");
    for (const [i, bay] of GARAGE_BAY_DOORS.entries()) {
      sunlight.update(.6, 1, i);
      assert.equal(root.visible, true);
      assert.deepEqual(beams.filter(beam => beam.visible), [beams[i]]);
      assert.deepEqual(beams[i].position.toArray(), bay.position);
      const lift = beams[i].material.uniforms.lift.value;
      assert.ok(Math.abs(beams[i].scale.y * lift - bay.height * .6) < 1e-5);
      const origin = new Vector3(bay.position[0], 1.5, 0);
      assert.equal(new Raycaster(origin, new Vector3(0, 0, 1)).intersectObject(root).length, 0);
    }
    sunlight.updateBays([.5, 0, 1], .75);
    assert.deepEqual(beams.map(beam => beam.visible), [true, false, true]);
    assert.equal(sky.material.opacity, .75);
    assert.equal(glare.material.uniforms.daylight.value, .75);
    assert(palms.material.opacity > 0 && palms.material.opacity < .75);
    sunlight.updateBays([1, 1, 1], 0);
    assert.equal(root.visible, false, "no golden light at night");
    assert.equal(palms.material.opacity, 0);
    assert.equal(glare.material.uniforms.daylight.value, 0);
    sunlight.updateBays([0, 0, 0], 1);
    assert.equal(root.visible, false, "closed shutters block the light");
    sunlight.updateBays([0, 0, 0], 1, true);
    assert.equal(sky.material.opacity, 1, "an outside camera retains the horizon as the door closes");
    assert.ok(beams.every(beam => !beam.visible));
  } finally {
    sunlight.dispose();
  }
});
