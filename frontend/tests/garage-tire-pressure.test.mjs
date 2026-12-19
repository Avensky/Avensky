import assert from "node:assert/strict";
import test from "node:test";
import { Group, Vector3 } from "three";
import { createTireSampler } from "../src/game/preview/garageTirePressure.ts";
import { createGarageTurbine } from "../src/game/preview/garageTurbine.ts";
import dimensions from "../src/vehicles/tuning/dimensions.json" with { type: "json" };

function close(a, b) { assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`); }

test("four measured contact patches follow the parked car through a turn and reverse", () => {
  const frame = new Group(), deck = new Group(), car = new Group(), sample = createTireSampler();
  car.add(frame);
  deck.position.set(-3.1, 0, .8);
  frame.position.set(-.02, .01, .03);
  for (const [id, size] of Object.entries(dimensions)) {
    for (const [yaw, travel] of [[0, 0], [1.4, 1.8], [-1.25, -.7]]) {
      car.rotation.y = yaw;
      car.position.copy(deck.position);
      car.position.z += travel;
      const hits = [];
      sample(frame, deck, id, (x,z) => hits.push([x,z]));
      assert.equal(hits.length, 8, id);
      for (const [i, axle] of [size.front, size.rear].entries()) {
        for (const [side, sign] of [-1, 1].entries()) {
          const [a, b] = hits.slice(4 * i + 2 * side);
          const expected = new Vector3(sign * axle.track / 2, 0, axle.z).add(frame.position)
            .applyQuaternion(car.quaternion);
          close((a[0] + b[0]) / 2, expected.x);
          close((a[1] + b[1]) / 2, expected.z + travel);
          close(Math.hypot(b[0] - a[0], b[1] - a[1]), axle.width * .0009);
        }
      }
    }
  }
});

test("the inspection table carries the scaled car and stays dark beneath airborne tires", () => {
  const table = new Group(), motion = new Group(), deck = new Group(), frame = new Group();
  const sample = createTireSampler();
  table.add(deck, motion);
  motion.rotation.y = Math.PI / 2;
  motion.add(frame);
  frame.scale.setScalar(1.32);
  const wheels = ["WHEEL_FL", "FR_WHEEL", "Wheel_RL", "RR_WHEEL"].map((name,i) => {
    const wheel = new Group();
    wheel.name = name;
    wheel.position.set(i % 2 ? -.84 : .84, .33, i < 2 ? 1.3 : -1.3);
    frame.add(wheel);
    return wheel;
  });
  const hits = () => {
    const result = [];
    sample(frame, deck, "brz", (x,z) => result.push([x,z]), undefined, true);
    return result;
  };
  const atRest = hits();
  table.rotation.y = 2.1;
  const rotated = hits();
  rotated.forEach(([x,z], i) => { close(x, atRest[i][0]); close(z, atRest[i][1]); });
  close(rotated[0][0], 1.32 * dimensions.brz.front.z);
  wheels[0].position.x += .05;
  close(hits()[0][1], rotated[0][1] - 1.32 * .05);
  wheels[0].position.y += .10;
  wheels[1].position.y += .10;
  assert.deepEqual(hits(), rotated.slice(4), "only rear tires touch during the hop");
});

test("pressure coalesces at seams, holds at idle and fades as each axle clears the floor", () => {
  const floor = new Group(), frame = new Group(), sample = createTireSampler();
  const pad = createGarageTurbine(3.1);
  const cells = () => pad.uniforms.pressure.value.filter(c => c.z > 0);
  const settle = () => {
    for (let i = 0; i < 8; i++) {
      sample(frame, floor, "brz", pad.press);
      const wake = pad.advance(.1, false, false);
      if (i === 7) assert.equal(wake, false, "stationary tires let the garage sleep");
    }
    assert.ok(cells().every(c => c.z === 1));
  };
  settle();
  assert.equal(cells().length, 6, "wide rear tires straddle seams");
  frame.position.z = 1.85;
  settle();
  assert.equal(cells().length, 4, "each rear tire crosses a seam after the front axle leaves");
  assert.ok(cells().every(c => Math.abs(c.y - (1.85 + dimensions.brz.rear.z)) < .29));
  frame.position.z = 4.3;
  settle();
  assert.equal(cells().length, 0);
  frame.position.z = 0;
  settle();
  for (let i = 0; i < 35; i++) {
    sample(frame, floor, "brz", pad.press);
    pad.press(Math.sin(i) * 2, Math.cos(i) * 2);
    pad.press(Math.cos(i) * 2, Math.sin(i) * 2);
    pad.advance(.016, false, false);
    assert.equal(cells().filter(c => c.z === 1).length, 8, "footstep trails do not evict tires");
  }
  pad.dispose();
});

test("unprofiled road cars use their footprint, other displays have no tire pressure", () => {
  const frame = new Group(), floor = new Group(), sample = createTireSampler();
  const hits = [];
  const press = (x,z) => hits.push([x,z]);
  const size = { width: 2.15, length: 4.8 };
  for (const id of ["louisiana", "tank", "hawaii-rescue", undefined]) sample(frame, floor, id, press, size);
  assert.equal(hits.length, 0);
  sample(frame, floor, "new-road-car", press, size);
  assert.equal(hits.length, 8);
  assert.ok(hits.every(([x,z]) => Math.abs(x) < size.width / 2 && Math.abs(z) < size.length / 2));
});
