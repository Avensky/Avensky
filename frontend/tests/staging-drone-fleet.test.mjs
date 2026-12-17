import assert from "node:assert/strict";
import test from "node:test";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { isFleetGround, isTestAircraft, stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { stagingSceneryFor } from "../src/worldBuilder/props/stagingScenery.ts";

test("the three quadcopters use their original models at the flight body's dimensions in the editor and game", () => {
  const drones = stagingTestVehicles.filter(vehicle => vehicle.motion === "drone");
  assert.deepEqual(drones.map(drone => drone.id).sort(), ["granad-ba1000t", "hornet-quadcopter", "stage-perun-f"]);
  for (const drone of drones) {
    assert.ok(isTestAircraft(drone));
    assert.equal(drone.url, drone.id === "stage-perun-f" ? "/models/staging-roster/perun-f.glb" : vehicleModelUrl(drone.id));
    assert.deepEqual(drone.transform.size, drone.dimensions);
    assert.equal(pieceById(drone.id)?.source, drone.url);
  }
});

test("the marina truck category includes the Tatra with six independently positioned wheel groups", () => {
  assert.deepEqual(stagingTestVehicles.filter(isFleetGround).filter(vehicle => vehicle.fleetGroup === "truck").map(vehicle => vehicle.id).sort(), [
    "stage-garbage-truck", "stage-heavy-truck-01", "stage-heavy-truck-02", "stage-heavy-truck-03",
    "stage-medium-truck", "stage-semi-truck-white-trailer", "stage-tatra-815",
  ]);
  const tatra = stagingTestVehicles.find(vehicle => vehicle.id === "stage-tatra-815");
  assert.equal(tatra.wheels.length, 6);
  assert.equal(tatra.wheels.filter(wheel => wheel.steers).length, 2);
});

test("the Harbor RIB has its own boat profile and a tender-sized World Builder piece", () => {
  const rib = stagingTestVehicles.find(vehicle => vehicle.id === "stage-harbor-rib");
  assert.equal(rib?.motion, "boat");
  assert.equal(rib.url, vehicleModelUrl("burke"));
  assert.deepEqual(rib.dimensions, [2.99, 1.64, 8.05]);
  assert.deepEqual(stagingSceneryFor(rib.id)?.size, rib.dimensions);
  assert.equal(pieceById(rib.id)?.source, rib.url);
});
