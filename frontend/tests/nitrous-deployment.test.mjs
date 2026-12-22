import test from "node:test";
import assert from "node:assert/strict";
import { ridePayload, saveBuild } from "../src/net/rideSetup.ts";
import { fleetBottleSelection, setCabinLayout } from "../src/game/heroes/cabinLayout.ts";
import { useHeroLoadouts } from "../src/vehicles/cosmetics/heroLoadouts.ts";

test("garage removal omits nitrous while preserving unrelated upgrades", () => {
  saveBuild("camaro", { stages: { turbo: 1, nitrous: 2 } });
  setCabinLayout("camaro", "bottle");
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, true);
  assert.equal(ridePayload("camaro").ride.stages.nitrous, 2);
  setCabinLayout("camaro", "empty");
  assert.deepEqual(ridePayload("camaro").ride.stages, { turbo: 1 });
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, undefined);
  saveBuild("unverified-model", { stages: { nitrous: 3 } });
  setCabinLayout("unverified-model", "bottle");
  assert.deepEqual(ridePayload("unverified-model"), {});
});

test("seat restoration leaves only a separately installed trunk bottle", () => {
  setCabinLayout("brz", "pair");
  assert.equal(ridePayload("frs").ride.nitrous_bottle, true);
  setCabinLayout("brz", "seat");
  assert.deepEqual(ridePayload("brz"), {});
  useHeroLoadouts.setState({ loadouts: { brz: { trunkProp: "blue-bottle" } } });
  assert.equal(ridePayload("brz").ride.nitrous_bottle, true);
  useHeroLoadouts.setState({ loadouts: {} });
  assert.deepEqual(ridePayload("brz"), {});
});

for (const id of ["timecar", "enforcer", "interceptor"]) {
  test(id + " cargo mount can be equipped and emptied without a seat swap", () => {
    setCabinLayout(id, "bottle");
    assert.equal(ridePayload(id).ride.nitrous_bottle, true);
    setCabinLayout(id, "empty");
    assert.deepEqual(ridePayload(id), {});
  });
}

test("marina selection explicitly installs and removes the A80 bottle only on its trial", () => {
  const car = "stage-supra-1998";
  setCabinLayout(car, "bottle");
  assert.deepEqual(fleetBottleSelection(car), { nitrous_bottle: true });
  for (const id of ["supra-1998", "stage-nissan-gt-r-black-edition", "timecar", "stage-harbor-rib"]) {
    assert.deepEqual(fleetBottleSelection(id), {});
  }
  setCabinLayout(car, "empty");
  assert.deepEqual(fleetBottleSelection(car), { nitrous_bottle: false });
});
