import test from "node:test";
import assert from "node:assert/strict";
import { Group, PerspectiveCamera, Vector3 } from "three";
import { applyCameraFraming } from "../src/components/camera/cameraPlacement.ts";
import { applyBrzFocus, bindBrzFocus, closeBrzFocus, setBrzFocus, useBrzFocus } from "../src/vehicles/cockpit/brzFocus.ts";

function rectangle(x, y, z, w, h) {
  return [-1, 1].flatMap(j => [-1, 1].map(i => new Vector3(x + i*w/2, y - j*h/2, z)));
}
const cluster = rectangle(.36, .76, .44, .265, .117);
const consoleFace = rectangle(.007, .70, .375, .15, .073);
const faces = { cluster, console: consoleFace };

function setup(t, aspect) {
  const car = new Group(), camera = new PerspectiveCamera(75, aspect, .05, 200);
  const rig = bindBrzFocus("driver", car, faces);
  t.after(() => rig.dispose());
  function seat() {
    camera.position.set(.36, .988, -.105).applyMatrix4(car.matrixWorld);
    camera.lookAt(new Vector3(.36, .72, .895).applyMatrix4(car.matrixWorld));
    applyCameraFraming(camera, aspect > 1 ? 27 : 11, 2);
    camera.updateMatrixWorld(true);
  }
  function frame(reduced = true, player = "driver") {
    seat();
    applyBrzFocus(camera, player, 1/60, reduced);
  }
  seat();
  return {car, camera, rig, frame};
}

for (const [width, height] of [[844, 390], [390, 844], [1280, 720]]) {
  test(`dashboard at ${width}x${height} keeps the seated eye and frames the requested face while moving`, t => {
    const { car, camera, frame } = setup(t, width / height);
    const initial = camera.projectionMatrix.clone();
    const eye = camera.position.clone(), orientation = camera.quaternion.clone();
    for (const mode of ["cluster", "console"]) {
      setBrzFocus(mode);
      frame(true, "remote");
      assert.ok(initial.equals(camera.projectionMatrix));
      frame();
      assert.ok(eye.equals(camera.position) && orientation.equals(camera.quaternion));
      assert.equal(camera.fov, 75);
      const zoom = camera.projectionMatrix.clone();
      assert.ok(zoom.elements[0] > initial.elements[0]);
      for (let i = 0; i < 20; i++) {
        car.position.set(i*2, i*.002, i*-4);
        car.rotation.y = .07*i;
        car.updateMatrixWorld();
        frame();
        const points = faces[mode].map(p => p.clone().applyMatrix4(car.matrixWorld).project(camera));
        for (const p of points) assert.ok(Math.abs(p.x) < .88 && Math.abs(p.y) < .69);
        const xs = points.map(p => p.x);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
        assert.ok(Math.abs(cx) < .01);
        assert.ok(Math.abs(camera.projectionMatrix.elements[0] - zoom.elements[0]) < 1e-9);
      }
      car.position.set(0,0,0); car.rotation.y = 0; car.updateMatrixWorld();
      assert.equal(closeBrzFocus(), true);
      frame();
      assert.ok(initial.equals(camera.projectionMatrix));
      assert.equal(closeBrzFocus(), false);
    }
  });
}
test("focus eases, resets on handoff and cannot claim another driver's rig", t => {
  const { car, camera, rig, frame } = setup(t, 2);
  const initial = camera.projectionMatrix.clone();
  setBrzFocus("console");
  frame(false);
  const first = camera.projectionMatrix.elements[0];
  frame(false);
  assert.ok(first > initial.elements[0] && camera.projectionMatrix.elements[0] > first);
  rig.reset();
  frame(false);
  assert.ok(initial.equals(camera.projectionMatrix));
  const other = bindBrzFocus("driver", car, {cluster});
  t.after(() => other.dispose());
  setBrzFocus("console");
  assert.equal(useBrzFocus.getState().target, null);
  setBrzFocus("cluster");
  rig.dispose();
  frame();
  assert.equal(useBrzFocus.getState().target, "cluster");
  car.position.z = -5; car.updateMatrixWorld();
  camera.position.copy(car.position).add(new Vector3(0, 0, 2));
  camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  applyCameraFraming(camera, 27, 2);
  applyBrzFocus(camera, "driver", .016, true);
  assert.equal(useBrzFocus.getState().target, null);
  assert.ok(camera.projectionMatrix.equals(initial));
});
