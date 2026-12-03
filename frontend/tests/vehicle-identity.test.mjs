import assert from "node:assert/strict";
import test from "node:test";
import { canonicalVehicleId } from "../src/vehicles/vehicleIdentity.ts";

test("renderer, cabin and entry readiness share the same model identity for supported aliases", () => {
  for (const [model, aliases] of Object.entries({
    ae86: ["ae86", "TOYOTA_AE86"],
    brz: ["brz", "subaru-brz", "frs", "fr-s", " SCION_FRS ", "scion-fr-s", "gt86", "toyota-gt86"],
    camaro: ["camaro", "camaro-2017"],
    supra: ["supra", "supra-2020", "gr-supra", "toyota-supra", "a90", "toyota-a90"],
  })) for (const alias of aliases) assert.equal(canonicalVehicleId(alias), model);
  assert.equal(canonicalVehicleId("sierra"), "sierra");
  assert.equal(canonicalVehicleId("constructor"), "constructor");
  assert.equal(canonicalVehicleId(null), "");
});
