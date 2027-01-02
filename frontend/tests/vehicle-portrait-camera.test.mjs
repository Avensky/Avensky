import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, Group, MathUtils, Mesh, Vector3 } from "three";
import { capturePatrolPortrait } from "../src/game/preview/patrolPortrait.ts";
import { VEHICLE_PORTRAIT, vehiclePortraitCamera, vehiclePortraitForwardYaw } from "../src/game/preview/vehiclePortraitCamera.ts";

test("vehicle cards show a front three-quarter view toward screen-right at every source yaw", () => {
  for (const degrees of [0, -90, 90, 180, 45, -45]) {
    const bounds = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(2, 1.8, 5));
    const camera = vehiclePortraitCamera(bounds, degrees);
    const nose = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(degrees));
    const front = nose.clone().project(camera);
    const back = nose.clone().negate().project(camera);
    assert.ok(front.x > back.x, "front is on the right");
    assert.ok(front.z < back.z, "front is nearer than rear");
    assert.ok(front.y < back.y, "camera is above the car");
    const eye = camera.position.clone().normalize();
    assert.ok(Math.abs(MathUtils.radToDeg(Math.asin(eye.y)) - 12) < 1e-6);
    assert.ok(Math.abs(MathUtils.radToDeg(eye.setY(0).angleTo(nose)) - 48) < 1e-6);
  }
});

test("road noses and the two naval bows face right despite opposite source axes", () => {
  const box = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(2, 2, 5));
  for (const [id, z] of [["brz", 1], ["tank", 1], ["hawaii-rescue", -1], ["louisiana", 1]]) {
    const camera = vehiclePortraitCamera(box, vehiclePortraitForwardYaw(id));
    assert.ok(new Vector3(0, 0, z).project(camera).x > 0, id);
  }
});

test("rotated rescue and carrier models put their nose closer on the right", () => {
  for (const [id,placement,x] of [["stage-rescue-helicopter",0,-1],["stage-uss-nimitz",90,1]]) {
    const camera = vehiclePortraitCamera(new Box3(new Vector3(-2,-1,-1),new Vector3(2,1,1)),
      vehiclePortraitForwardYaw(id,placement));
    const bow = new Vector3(x,0,0).project(camera);
    assert.ok(bow.x > 0 && bow.z < new Vector3(-x,0,0).project(camera).z);
  }
});

test("one 512×300 frame contains the entire box, from a low coupe to a long hull or high mast", () => {
  const { width, height } = VEHICLE_PORTRAIT;
  assert.deepEqual([width, height], [512, 300]);
  for (const size of [[2, 1.2, 4.2], [2, 3.7, 6], [2, 10, 3], [12, 13, 175], [.08, .06, .17]]) {
    const box = new Box3().setFromCenterAndSize(new Vector3(), new Vector3(...size));
    const camera = vehiclePortraitCamera(box);
    const clip = box.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    assert.ok(clip.min.z > -1 && clip.max.z < 1, "no depth clipping");
    assert.ok(clip.min.x >= -.880001 && clip.max.x <= .880001);
    assert.ok(clip.min.y >= -.840001 && clip.max.y <= .840001);
    assert.ok(clip.max.x > .879999 || clip.max.y > .839999, "uses all available space along one axis");
    assert.ok(Math.abs((camera.right - camera.left) / (camera.top - camera.bottom) - width / height) < 1e-6);
  }
});

test("inspection reuses its renderer and points the captured nose right without moving the live model", async () => {
  const model = new Group().add(new Mesh(new BoxGeometry(2, 1.5, 5)));
  model.position.set(9, 1, -4);
  const controller = new AbortController();
  let rendered = false, target = null;
  const renderer = {
    xr: {isPresenting: false},
    getRenderTarget: () => target, setRenderTarget: value => { target = value; },
    getClearAlpha: () => 1, getScissorTest: () => false,
    setClearAlpha() {}, setScissorTest() {}, clear() {},
    render(scene, camera) {
      assert.deepEqual([target.width, target.height], [512, 300]);
      const clone = scene.children[0];
      const nose = clone.localToWorld(new Vector3(0, 0, 2.5)).project(camera);
      assert.ok(nose.x > 0);
      assert.ok(clone.position.length() < 1e-6);
      rendered = true;
    },
    async readRenderTargetPixelsAsync() { controller.abort(); },
  };
  await capturePatrolPortrait(renderer, model, null, "test-car", "custom", controller.signal);
  assert.equal(rendered, true);
  assert.equal(target, null);
  assert.deepEqual(model.position.toArray(), [9, 1, -4]);
  model.children[0].geometry.dispose();
  model.children[0].material.dispose();
});
