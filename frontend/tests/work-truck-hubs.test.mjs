import profiles from "../../avenlab-server/src/assets/work-suspension.json" with {type:"json"};
import { strict as assert } from "node:assert";
import test from "node:test";
import { hasWorkHubs, hubSampleIndex, workHubHeight } from "../src/vehicles/tools/workTruckHubs.ts";
import { workshopMetadata, workshopTrucks } from "../src/vehicles/stagingTestVehicles.ts";
import trucks from "../../avenlab-server/src/assets/staging-test-vehicles.json" with {type:"json"};
import workFleet from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};
import previews from "../scripts/staging-truck-previews.json" with {type:"json"};

test("work rigs retain every authored hub offset from full droop to the compression stop", () => {
  assert.equal(new Set(workFleet).size, 7 + workshopTrucks.length);
  assert.deepEqual(Object.keys(profiles).sort(), [...workFleet.filter(id => !workshopMetadata.has(id)), "review-lightbody-85","review-valley-32","review-tactical-44","review-s730-2016","review-vito-ambulance","review-shvan-92"].sort());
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
  for (const id of ["review-w09-wrecker", "review-w09-trx-recovery", "stage-supra-1998", "review-tacoma-baja"]) {
    assert.ok(!hasWorkHubs(id));
  }
});

test("each physical hub follows only its own bump and rebound regardless of snapshot order", () => {
  const rigs = trucks.filter(t => t.wheels.length > 4);
  assert.deepEqual(rigs.map(t => t.wheels.length).sort((a,b) => a-b), [6,6,6,10]);
  for (const rig of rigs) {
    const { id, originY, wheelRadius, wheels } = rig;
    const vehicle = { ...rig, motion: "ground" };
    const parked = wheelRadius - originY;
    for (const moving of wheels) {
      for (const travel of [.06, -.04]) {
        const samples = wheels.map(hub => ({
          left: hub.center[0] < 0, z: hub.center[2], y: parked + (hub === moving ? travel : 0),
        })).reverse();
        for (const hub of wheels) {
          const index = hubSampleIndex(samples, hub, vehicle, 1);
          assert.ok(index >= 0, id);
          const y = workHubHeight(hub.center[1], samples[index].y, originY, wheelRadius, id);
          assert.ok(Math.abs(y - hub.center[1] - (hub === moving ? travel : 0)) < 1e-6, id + " " + hub.name);
        }
      }
    }
  }
});

test("legacy four-contact snapshots support the dry van tractor and all three trailer axles", () => {
  const rig = trucks.find(t => t.id === "stage-heavy-truck-01");
  const vehicle = { ...rig, motion: "ground" };
  assert.ok(rig.wheels.some(hub => !hub.steers && hub.center[2] > 0));
  const samples = [rig.frontAxle, rig.rearAxle].flatMap(z => [true,false].map(left => ({ z, left })));
  for (const hub of rig.wheels) {
    const index = hubSampleIndex(samples, hub, vehicle, 1);
    assert.equal(index, (hub.steers ? 0 : 2) + (hub.left ? 0 : 1));
  }
});

test("only measured workshop vehicles get travel, limited to clear their wheel arches", () => {
  assert.equal(workshopTrucks.length, 15);
  for (const { id } of previews) assert.equal(hasWorkHubs(id), workshopMetadata.has(id));
  for (const { id, wheelRadius, originY } of workshopTrucks) {
    assert.ok(hasWorkHubs(id));
    const visual = id === "review-shvan-92" ? .02 : id === "review-vito-ambulance" ? .04 : id === "review-s730-2016" ? .05 : id === "review-tactical-44" ? .06 : id === "review-valley-32" ? .03 : undefined;
    const bump = visual ?? (id === "review-lightbody-85" ? .118 : ["review-f450-platinum","review-f150-raptor-crew"].includes(id) ? .155 : .125);
    const drop = ["review-vito-ambulance","review-shvan-92","review-s730-2016"].includes(id) ? .095 : visual ?? .125;
    for (const [delta, expected] of [[0,0],[-.1,-Math.min(.1,drop)],[.12,Math.min(.12,bump)],[.35,bump],[-.5,-drop],[NaN,0]]) {
      const y = workHubHeight(wheelRadius, wheelRadius-originY+delta, originY, wheelRadius, id);
      assert.ok(Math.abs(y - wheelRadius - expected) < 1e-6, id);
    }
  }
});

test("packed semi follows ten struts and keeps spares outside the rolling groups", () => {
  const rig = trucks.find(t => t.id === "stage-semi-truck-white-trailer");
  assert.ok(hasWorkHubs(rig.id));
  assert.equal(rig.wheels.length, 0); // splitRoadWheels supplies the hubs
  const vehicle = { ...rig, motion: "ground" };
  const samples = [rig.frontAxle, 2.8, -2.8, -4, -5.3].flatMap(z => [true, false].map(left => ({ z, left })));
  const legacy = [rig.frontAxle, rig.rearAxle].flatMap(z => [true, false].map(left => ({ z, left })));
  for (const [i, { z, left }] of samples.entries()) {
    const hub = { center: [left ? -1 : 1, .5, z + .09], left, steers: i < 2 };
    assert.equal(hubSampleIndex(samples, hub, vehicle, 1), i);
    assert.equal(hubSampleIndex(legacy, hub, vehicle, 1), (i < 2 ? 0 : 2) + i % 2);
    const height = workHubHeight(.5, rig.wheelRadius - rig.originY + .06, rig.originY, rig.wheelRadius, rig.id);
    assert.ok(Math.abs(height - .56) < 1e-6);
  }
});
