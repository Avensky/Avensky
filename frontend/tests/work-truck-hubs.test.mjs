import profiles from "../../avenlab-server/src/assets/work-suspension.json" with {type:"json"};
import { strict as assert } from "node:assert";
import test from "node:test";
import { hasWorkHubs, workHubHeight } from "../src/vehicles/tools/workTruckHubs.ts";
import { workshopMetadata, workshopTrucks } from "../src/vehicles/stagingTestVehicles.ts";
import trucks from "../../avenlab-server/src/assets/staging-test-vehicles.json" with {type:"json"};
import workFleet from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};
import previews from "../scripts/staging-truck-previews.json" with {type:"json"};

test("work rigs retain every authored hub offset from full droop to the compression stop", () => {
  assert.equal(new Set(workFleet).size, 7 + workshopTrucks.length);
  assert.deepEqual(Object.keys(profiles).sort(), workFleet.filter(id => !workshopMetadata.has(id)).sort());
  for (const id of [...workFleet.filter(id => !workshopMetadata.has(id)), "stage-tatra-815"]) {
    assert.ok(hasWorkHubs(id));
    const {wheels, wheelRadius, originY, mass} = trucks.find(t => t.id === id);
    assert.ok(mass >= 2000 && wheels.length >= 4);
    assert.equal(wheels.filter(wheel => wheel.steers).length, 2);
    const p = profiles[id];
    const bump = p ? p.bumpMm / 1000 : .095;
    const drop = p ? (p.sagMm / .8 + 20) / 1000 : .11;
    for (const {center:[x,y],left} of wheels) {
      assert.equal(left, x < 0);
      for (const [delta,expected] of [[0,0],[-0.035,-0.035],[0.065,0.065],[bump,bump],[-drop,-drop],[0.35,bump],[-0.5,-drop],[NaN,0]]) {
        const next = workHubHeight(y, wheelRadius-originY+delta, originY, wheelRadius, id);
        assert.ok(Math.abs(next-y-expected) < 1e-6, id);
      }
    }
  }
  for (const id of ["stage-semi-truck-white-trailer", "review-w09-wrecker", "review-w09-trx-recovery", "stage-supra-1998", "review-tacoma-baja"]) {
    assert.ok(!hasWorkHubs(id));
  }
});

test("only measured workshop pickups get travel, limited to clear their wheel arches", () => {
  assert.equal(workshopTrucks.length, 9);
  for (const { id } of previews) assert.equal(hasWorkHubs(id), workshopMetadata.has(id));
  for (const { id, wheelRadius, originY } of workshopTrucks) {
    assert.ok(hasWorkHubs(id));
    for (const [delta, expected] of [[0,0],[-.1,-.1],[.12,.12],[.35,["review-f450-platinum","review-f150-raptor-crew"].includes(id) ? .155 : .125],[-.5,-.125],[NaN,0]]) {
      const y = workHubHeight(wheelRadius, wheelRadius-originY+delta, originY, wheelRadius, id);
      assert.ok(Math.abs(y - wheelRadius - expected) < 1e-6, id);
    }
  }
});
