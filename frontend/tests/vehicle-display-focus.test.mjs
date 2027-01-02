import test from "node:test";
import assert from "node:assert/strict";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { detailZoom, rimInspectionNear, vehicleDetailViews, upgradeDetail } from "../src/game/preview/vehicleDetailViews.ts";
import { upgradeGroups } from "../src/game/heroes/upgradeGroups.ts";
import { gateGarageFloorCapture } from "../src/game/preview/garageFloorEffects.ts";

test("upgrade views point at the visible region without guessing internal parts", () => {
  const choices = {
    turbo: "engine", intake: "engine", nitrous: "engine", exhaust: "rear",
    radiator: "nose", intercooler: "nose", tires: "wheel", brakes: "brakes",
    suspension: "arch", gearing: "side", weight: "body", aero: "aero",
  };
  assert.equal(new Set(upgradeGroups.road.map(group => group.detail)).size, 6);
  for (const group of upgradeGroups.road) {
    assert.equal(group.detail, choices[group.parts[0]]);
    for (const id of group.parts) {
      assert.ok(choices[id]);
      assert.equal(upgradeDetail(id), choices[id]);
    }
  }
  assert.equal(upgradeDetail("unknown"), null);
});

test("detail shots respect translated model bounds, wheel contact, and the available viewport", () => {
  const body = new Box3(new Vector3(4, 2, 1), new Vector3(6, 3.5, 5.6));
  const wheels = new Box3(new Vector3(4.1, 2, 1.5), new Vector3(5.9, 2.7, 5));
  const shots = vehicleDetailViews(body, wheels);
  assert.equal(shots.wheel.at.x, wheels.min.x);
  assert.equal(shots.backWheel.at.x, wheels.min.x);
  assert.ok(Math.abs(shots.backWheel.at.z - 1.85) < 1e-6);
  assert.ok(Math.abs(shots.wheel.at.z - 4.65) < 1e-6);
  assert.ok(shots.rear.eye.z < body.min.z && shots.nose.eye.z > body.max.z);
  assert.ok(shots.plate.eye.z < body.min.z && shots.plate.span < shots.rear.span);
  assert.equal(shots.plate.eye.x, shots.plate.at.x);
  assert.ok(shots.brakes.span < shots.wheel.span && shots.wheel.span < shots.arch.span);
  assert.ok(shots.arch.at.y > shots.brakes.at.y);
  assert.ok(shots.aero.eye.z < body.min.z && shots.body.eye.y > body.max.y);
  assert.ok(shots.side.span > body.max.z - body.min.z);
  assert.ok(shots.side.eye.x < body.min.x);
  for (const shot of Object.values(shots)) {
    assert.ok(body.containsPoint(shot.at));
    assert.ok(!body.containsPoint(shot.eye));
    const wide = detailZoom(shot, 41, 720, 740, 610);
    const portrait = detailZoom(shot, 41, 720, 360, 350);
    assert.ok(wide > portrait && portrait > 0);
  }
  assert.deepEqual(vehicleDetailViews(new Box3(), wheels), {});
  assert.ok(vehicleDetailViews(body, body).wheel.at.z < body.max.z);
});

test("wide profiles keep both ends of a long pickup in the opening after the side wall limits camera travel", () => {
  const pickup = new Box3(new Vector3(-1.24, 0, -2.94), new Vector3(1.24, 2.22, 2.94));
  const { side, aero, rear } = vehicleDetailViews(pickup, pickup);
  // Leave room for the light rack behind the normal pad orientation.
  assert.ok(aero.eye.z < pickup.min.z && aero.eye.z * 1.32 > -4.2);
  assert.ok(rear.eye.z < pickup.min.z && rear.eye.z * 1.32 > -4.95);
  assert.ok(rear.eye.y * 1.32 < .6);
  const camera = new PerspectiveCamera(48, 1280/720, .025, 100);
  camera.position.copy(side.eye);
  // The garage camera envelope ends about 6 m from the center of the pad.
  camera.position.x = Math.max(camera.position.x, -6/1.32);
  camera.lookAt(side.at);
  camera.zoom = detailZoom(side, camera.fov, 720, 618, 637);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  for (const z of [pickup.min.z, pickup.max.z]) {
    const point = new Vector3(pickup.min.x, side.at.y, z).project(camera);
    assert.ok(Math.abs(point.x * 640) < 309, 'both bumpers must fit the 618 px opening');
  }
});

test("the floor reports a deferred capture after a rapid edit and clears it after rendering", () => {
  let draws = 0, time = 0;
  const pending = [];
  const floor = { userData: {}, onBeforeRender: () => { draws++; } };
  gateGarageFloorCapture(floor, () => time, .08, delay => pending.push(delay));
  floor.onBeforeRender();
  time = .02;
  floor.onBeforeRender();
  assert.equal(draws, 1);
  assert.ok(Math.abs(pending.at(-1) - .06) < 1e-7);
  time = .081;
  floor.onBeforeRender();
  assert.equal(draws, 2);
  assert.equal(pending.at(-1), 0);
});

test("locked rim inspection clears the foreground and preserves the full wheel at garage scale", () => {
  for (const [width, height, length, tire] of [
    [.74, 1.15, 2.04, .62], [1.8, 1.3, 4.2, .64], [2.06, 1.99, 6.03, .86], [2.5, 3.9, 11, 1.1],
  ]) {
    const body = new Box3(new Vector3(-width/2, 0, -length/2), new Vector3(width/2, height, length/2));
    const support = new Box3(new Vector3(-width*.46, 0, -length*.42), new Vector3(width*.46, tire, length*.42));
    const { wheel } = vehicleDetailViews(body, support);
    for (const scale of [.58, 1, 1.32]) {
      const camera = new PerspectiveCamera(41, 16/9);
      const target = wheel.at.clone().multiplyScalar(scale);
      camera.position.copy(wheel.eye).multiplyScalar(scale);
      camera.lookAt(target);
      camera.near = rimInspectionNear(.015, camera.position.distanceTo(target), wheel.rise*scale);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // Clothing closer to the wheel than the middle of the sightline also needs to clear it.
      const foreground = camera.position.clone().sub(target).normalize().multiplyScalar(.4*tire*scale).add(target);
      assert.ok(foreground.project(camera).z < -1);
      for (const offset of [-.1, 0, .32]) for (let i=0; i<32; i++) {
        const a = i*Math.PI/16;
        const sample = new Vector3(wheel.at.x + offset*tire, (.5 + .5*Math.cos(a))*tire,
          wheel.at.z + .5*Math.sin(a)*tire).multiplyScalar(scale).project(camera);
        assert.ok(sample.z > -1 && sample.z < 1, "sidewall, outer lip and hub must remain in view");
      }
    }
  }
  assert.equal(rimInspectionNear(.015, .01, 1), .015);
});
