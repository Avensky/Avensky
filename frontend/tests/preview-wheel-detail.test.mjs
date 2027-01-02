import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Vector3 } from "three";
import { frameRim, previewWheelDetail } from "../src/game/preview/previewWheelDetail.ts";

const suv = "review-hummer-h1";
const bike = "review-suzuki-gsxr-750";

function fixture(name) {
  const pad = new Group(), root = new Group(), fork = new Group(), spin = new Group();
  const tire = new Mesh(new BoxGeometry(.2, .5, .5));
  tire.name = name;
  pad.add(root);
  root.add(fork);
  fork.add(spin);
  spin.add(tire);
  pad.position.set(100, 50, -80);
  pad.rotation.y = .9;
  pad.scale.setScalar(3);
  root.position.y = .1;
  fork.position.set(0, .2, .6);
  return { root, fork, spin, tire };
}

test("H1 rim stays on the front tire in model space after display scaling and rotation", () => {
  const {root, fork} = fixture("Tire_FR");
  fork.position.x = -.9;
  const other = new Mesh(new BoxGeometry(.2, .6, .6));
  other.name = "Tire_RR";
  other.position.z = -1;
  root.add(other);
  const details = previewWheelDetail(suv, root);
  assert.deepEqual(Object.keys(details), ["wheel"]);
  const {at, eye, span, rise} = details.wheel;
  assert.ok(at.distanceTo(new Vector3(-.9, .3, .6)) < 1e-6);
  assert.ok(eye.x < at.x);
  assert.ok(Math.abs(span - 1) < 1e-6);
  assert.ok(Math.abs(rise - .775) < 1e-6);
});

test("Suzuki rim follows the nested slider even when the wheel pivot is at zero", () => {
  const {root, fork, spin, tire} = fixture("Tire_F");
  fork.scale.setScalar(1.2);
  fork.rotation.y = Math.PI / 2;
  tire.position.z = .25;
  const {wheel} = previewWheelDetail(bike, root);
  assert.ok(wheel.at.distanceTo(new Vector3(.3, .3, .6)) < 1e-6);
  assert.ok(Math.abs(wheel.span - 1.2) < 1e-6);
  assert.equal(spin.position.length(), 0);
});

test("Other vehicles and missing, collapsed or invalid tires keep their existing camera", () => {
  const {root, tire} = fixture("Tire_F");
  assert.equal(previewWheelDetail(suv, root), undefined);
  assert.equal(previewWheelDetail("review-another", root), undefined);
  tire.scale.y = 0;
  assert.equal(previewWheelDetail(bike, root), undefined);
  tire.scale.y = NaN;
  assert.equal(previewWheelDetail(bike, root), undefined);
});

test("Measured road and pickup shots preserve the established lens coverage", () => {
  const at = new Vector3(-.8, .35, 1.5);
  const frame = frameRim(at, .35);
  assert.deepEqual(frame.at.toArray(), [-.8, .35, 1.5]);
  assert.deepEqual(frame.eye.toArray(), [-2.8, .55, 1.98]);
  assert.equal(frame.rise, .35 * 3.1);
  assert.equal(frame.span, .35 * 4);
});

test("A wide front tread fits inside the rim camera near plane", () => {
  const {root, tire} = fixture("Tire_FR");
  tire.geometry = new BoxGeometry(.38, .91, .91);
  const {wheel} = previewWheelDetail(suv, root);
  const direction = wheel.eye.clone().sub(wheel.at).normalize();
  // Project the rim and both shoulders of a 380 mm wide cylindrical tire.
  const closest = Math.abs(direction.x) * .19 + Math.hypot(direction.y, direction.z) * .455;
  assert.ok(closest < wheel.rise * .16);
});
