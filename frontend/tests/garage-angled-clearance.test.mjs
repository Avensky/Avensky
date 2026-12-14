import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";
import { approachBay, fitsGarage, moveGarageCar, rearClearOfBays } from "../src/game/preview/garageParkingPhysics.ts";

// Measure the actual built-in exteriors, including mirrors. The same authored
// fixed-point vertices become the garage's visible fleet seed on a cold load.
const seeds = JSON.parse(fs.readFileSync(new URL("../src/vehicles/fleetSeeds.json", import.meta.url)));
function exterior(model) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const part of seeds[model]) {
    const bytes = Buffer.from(part.data, "base64");
    for (let i = 0; i < part.vertices * 3; i++) {
      const axis = i % 3, value = bytes.readInt16LE(i * 2) / 1000 + part.pivot[axis];
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  return { width: max[0] - min[0], height: max[1] - min[1], length: max[2] - min[2] };
}
const cars = ["brz", "sierra"].map(model => [model, exterior(model)]);
const gas = { throttle: 1, steer: 0, brake: 0 };

function driveThrough(index, degrees, car, obstacles) {
  const bay = GARAGE_BAY_DOORS[index], yaw = degrees * Math.PI / 180;
  const z = bay.position[2] - 3.4;
  const pose = { x: bay.position[0] + Math.tan(yaw) * (z - bay.position[2]), z, yaw, speed: 0 };
  assert(fitsGarage(pose.x, pose.z, pose.yaw, car, () => 1, obstacles), "approach starts inside real room clearance");
  for (let i = 0; i < 240 && !rearClearOfBays(pose, car); i++) {
    const requested = approachBay(pose, car);
    assert.equal(requested, index, "angled approach must open its intended shutter, not the neighboring bay");
    moveGarageCar(pose, car, gas, 1 / 60, bayIndex => Number(bayIndex === requested), obstacles);
  }
  assert(rearClearOfBays(pose, car), `full body must clear bay ${index + 1} at ${degrees} degrees`);
  assert(pose.speed > 0, "clearance must come from continued movement rather than a teleport or stop");
}

test("measured BRZ and Sierra exteriors cross the furnished center bay at 15, 25 and 30 degrees", () => {
  assert(cars[1][1].width > 2.4 && cars[1][1].length > 5.8, "retain the actual widest road vehicle, including mirrors");
  for (const [, car] of cars)
    for (const degrees of [-30, -25, -15, 15, 25, 30]) driveThrough(1, degrees, car);
});

test("all three actual openings accept mild angled exits with full size bodies", () => {
  // Isolate the authored shell from movable workshop furniture for edge bays;
  // the furnished center-bay test above still exercises the production layout.
  for (const [, car] of cars)
    for (const index of [0, 1, 2])
      for (const degrees of [-15, 15]) driveThrough(index, degrees, car, []);
});

test("exact clearance preserves walls, closed shutters, headroom and door-jamb contact", () => {
  const bay = GARAGE_BAY_DOORS[1], [x, , z] = bay.position, yaw = 25 * Math.PI / 180;
  for (const [, car] of cars) {
    assert.equal(fitsGarage(x, z, yaw, car, () => 0, []), false, "a closed sheet blocks the angled body");
    assert.equal(fitsGarage(x, z, yaw, car, () => (car.height - .01) / bay.height, []), false, "a low sheet still blocks the roof");
    assert.equal(fitsGarage(x + 1.25, z, yaw, car, () => 1, []), false, "a genuine jamb strike is rejected");
    assert.equal(fitsGarage(-6.7, 4, yaw, car, () => 1, []), false, "the side wall remains solid inside the room");
    assert(fitsGarage(-7, 14, 0, car, () => 1, []), "after clearing the finite wall the car can turn onto the apron");
  }
});
