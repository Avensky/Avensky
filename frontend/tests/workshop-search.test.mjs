import assert from "node:assert/strict";
import test from "node:test";
import { filterVehicles, vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { workshopResults } from "../src/game/heroes/workshopGroups.ts";

const entries = vehicleDirectory([
  { id: "ae86", vehicle: "ae86", name: "AE86", role: "dps" },
  { id: "brz", vehicle: "brz", name: "BRZ", role: "dps" },
  { id: "camaro", vehicle: "camaro", name: "CAMARO", role: "dps" },
], [
  { id: "stage-supra-1998", label: "Supra", motion: "ground", fleetGroup: "car" },
  { id: "stage-marina-solo-wood-kayak", label: "Kayak", motion: "boat" },
], new Set(["stage-supra-1998"]));
const search = (query, filters = {}, category = "cars") =>
  workshopResults(entries, category, { mode: "Class", group: "", access: "", query, anchor: 0, ...filters });
const ids = (...args) => search(...args).results.map(item => item.id);

test("AE86 matches both Trueno names and the new workshop labels across grouping modes", () => {
  for (const query of ["Toyota Sprinter Trueno", "Corolla-Trueno", "AE-86 Classics", "Trueno Japanese icons"]) {
    for (const mode of ["Class", "Make", "Collection"]) {
      assert.deepEqual(ids(query, { mode }), ["ae86"], query + " / " + mode);
    }
  }
  assert.deepEqual(ids("Avensky Coast"), ["brz"]);
  for (const term of ["GT86","Scion FR-S","FRS","Rocket Bunny","Coast 86 Wide","ZN6"]) {
    assert.deepEqual(ids(term), ["brz"], term);
  }
  assert.deepEqual(ids("Avensky Mesa 86"), ["ae86"]);
  assert.deepEqual(ids("Sports coupes"), ["ae86", "brz", "stage-supra-1998"]);
  assert.deepEqual(ids("Japanese icons Track day"), ["brz", "stage-supra-1998"]);
  assert.deepEqual(ids("Chevrolet American muscle"), ["camaro"]);
});

test("collection searches keep access, counts and the original selected vehicle", () => {
  const { groups, accessModes, results } = search("Japanese icons", { mode: "Make", group: "Mesa", access: "garage" });
  assert.equal(results.length, 1);
  assert.equal(results[0], entries[0]);
  assert.equal(groups.find(option => option.value === "Coast").count, 1);
  assert.equal(accessModes.find(option => option.value === "trial").count, 1);
  assert.deepEqual(ids("Classics", { access: "trial" }), ["stage-supra-1998"]);
  assert.deepEqual(ids("Sail & paddle", { access: "preview" }, "sea"), ["stage-marina-solo-wood-kayak"]);
  assert.deepEqual(ids("Sail & paddle", { access: "trial" }, "sea"), []);
  assert.deepEqual(filterVehicles(entries, "all", "Classics"), []);
});
