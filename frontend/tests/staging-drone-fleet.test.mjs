import assert from "node:assert/strict";
import test from "node:test";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { isFleetTruck, isTestAircraft, stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { pieceById } from "../src/worldBuilder/document/layoutDocument.ts";

test("the two quadcopters use their original models at the flight body's dimensions in the editor and game", () => {
  const drones = stagingTestVehicles.filter(vehicle => vehicle.motion === "drone");
  assert.deepEqual(drones.map(drone => drone.id).sort(), ["granad-ba1000t", "hornet-quadcopter"]);
  for (const drone of drones) {
    assert.ok(isTestAircraft(drone));
    assert.equal(drone.url, vehicleModelUrl(drone.id));
    assert.deepEqual(drone.transform.size, drone.dimensions);
    assert.equal(pieceById(drone.id)?.source, drone.url);
  }
});

test("the marina truck category contains the six work trucks", () => {
  assert.deepEqual(stagingTestVehicles.filter(isFleetTruck).map(vehicle => vehicle.id).sort(), [
    "stage-garbage-truck", "stage-heavy-truck-01", "stage-heavy-truck-02", "stage-heavy-truck-03",
    "stage-medium-truck", "stage-semi-truck-white-trailer",
  ]);
});
