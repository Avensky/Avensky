import test from "node:test";
import assert from "node:assert/strict";
import { ridePayload, saveBuild } from "../src/net/rideSetup.ts";
import { setCabinLayout } from "../src/game/heroes/cabinLayout.ts";
import { useHeroLoadouts } from "../src/vehicles/cosmetics/heroLoadouts.ts";

test("garage removal omits nitrous while preserving unrelated upgrades", () => {
  saveBuild("camaro", { stages: { turbo: 1, nitrous: 2 } });
  setCabinLayout("camaro", "bottle");
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, true);
  assert.equal(ridePayload("camaro").ride.stages.nitrous, 2);
  setCabinLayout("camaro", "empty");
  assert.deepEqual(ridePayload("camaro").ride.stages, { turbo: 1 });
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, undefined);
  saveBuild("timecar", { stages: { nitrous: 3 } });
  setCabinLayout("timecar", "bottle");
  assert.deepEqual(ridePayload("timecar"), {});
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
