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
  assert.deepEqual(ids("Sports coupes"), ["ae86", "brz", "stage-supra-1998"]);
  assert.deepEqual(ids("Japanese icons Track day"), ["brz", "stage-supra-1998"]);
  assert.deepEqual(ids("Chevrolet American muscle"), ["camaro"]);
});

test("collection searches keep access, counts and the original selected vehicle", () => {
  const { groups, accessModes, results } = search("Japanese icons", { mode: "Make", group: "Toyota", access: "garage" });
  assert.equal(results.length, 1);
  assert.equal(results[0], entries[0]);
  assert.equal(groups.find(option => option.value === "Subaru").count, 1);
  assert.equal(accessModes.find(option => option.value === "trial").count, 1);
  assert.deepEqual(ids("Classics", { access: "trial" }), ["stage-supra-1998"]);
  assert.deepEqual(ids("Sail & paddle", { access: "preview" }, "sea"), ["stage-marina-solo-wood-kayak"]);
  assert.deepEqual(ids("Sail & paddle", { access: "trial" }, "sea"), []);
  assert.deepEqual(filterVehicles(entries, "all", "Classics"), []);
});

test("Favorites use the exact vehicle key across career, fleet trials and previews", () => {
  const baja = "review-tacoma-baja", model = "review-model-3-standard-source";
  const sport = "review-model-3-realistic-graphics";
  const directory = vehicleDirectory([
    { id: "mechanic", vehicle: "fortuner", name: "Mechanic", role: "support" },
  ], [
    { id: baja, label: "Toyota Tacoma · Baja", motion: "ground", fleetGroup: "car" },
    { id: "review-tacoma-baja-sprint", label: "Baja Sprint", motion: "ground", fleetGroup: "truck" },
    { id: model, label: "Model 3", motion: "ground", fleetGroup: "car" },
    { id: sport, label: "Model 3 Sport", motion: "ground", fleetGroup: "car" },
  ],new Set([baja,model]));
  const saved = ["fortuner",baja,model,sport,"removed-from-release"];
  const favorites = (filters,selected=model) => workshopResults(directory,"all",
    {mode:"Class",group:"",access:"",query:"",anchor:0,favoritesOnly:true,...filters},selected,saved);
  assert.deepEqual(favorites().results.map(item=>item.id),["mechanic",baja,model]);
  assert.deepEqual(favorites({},sport).results.map(item=>item.id),["mechanic",baja,sport]);
  assert.equal(favorites().groups[0].count,3);
  assert.equal(favorites().accessModes[0].count,3);
  assert.deepEqual(favorites({query:"Baja"}).results.map(item=>item.id),[baja]);
  assert.deepEqual(favorites({access:"preview"}).results.map(item=>item.id),[sport]);
  assert.equal(favorites().accessModes.find(option=>option.value==="trial").count,2);
  const sprint="review-tacoma-baja-sprint";
  assert.equal(favorites({favoritesOnly:false}).results.length,3);
  assert.deepEqual(favorites({favoritesOnly:false, query:"Baja Sprint"}).results.map(item=>item.id),[sprint]);
  assert.deepEqual(favorites({query:"Baja Sprint"}).results,[]);
  assert.equal(favorites({},sport).results[2].access,"preview");
});
