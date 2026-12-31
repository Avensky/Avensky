import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { vehicleDirectory, vehicleResults } from "../src/game/alpha/vehicleDirectory.ts";
import { stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { statSync } from "node:fs";

const installed = new Set(["stage-supra-1998", "stage-city-bus", "stage-southwest-737", "stage-uss-nimitz"]);
const heroes = [
  { id: "mechanic", vehicle: "fortuner", name: "FORTUNER MECHANIC", role: "support" },
  { id: "supra", vehicle: "supra", name: "SUPRA", role: "dps" },
];
const entries = vehicleDirectory(heroes, stagingTestVehicles, installed);
const search = (category = "all", group = "", access = "", query = "") =>
  vehicleResults(entries, category, { group, access, query });
const matching = (...args) => search(...args).results.map(entry => entry.id);

test("model names, legacy names, vehicle types and access are independent filters", () => {
  assert.equal(entries.length, 50);
  assert.equal(new Set(entries.map(item => item.id)).size, 50);
  assert.deepEqual(matching("all", "", "garage", "Fortuner mechanic Toyota"), ["mechanic"]);
  assert.deepEqual(matching("cars", "Sports cars", "trial", "Toyota"), ["stage-supra-1998"]);
  assert.deepEqual(matching("cars", "Sports cars", "garage", "Toyota"), ["supra"]);
  assert.deepEqual(matching("air", "Airliners", "", "Southwest"), ["stage-southwest-737"]);
  assert.deepEqual(matching("air", "Helicopters", "preview", "HD"), ["stage-ah-64-detailed"]);
  assert.deepEqual(matching("sea", "Naval", "trial", "aircraft carrier"), ["stage-uss-nimitz"]);
  assert.deepEqual(matching("sea", "Kayaks", "", "two seat"), ["stage-marina-tandem-wood-kayak"]);
  assert.deepEqual(matching("trucks", "Equipment", "preview", "digger"), ["stage-zbl-excavator"]);
  assert.deepEqual(matching("trucks", "Bus & van", "trial"), ["stage-city-bus"]);
  assert.deepEqual(matching("all", "", "preview", "fleet trial"), []);
  assert.equal(matching("all", "", "trial").length, installed.size);
  assert.equal(matching("all", "", "preview").length, stagingTestVehicles.length - installed.size - 1);
  assert.equal(matching("all", "", "", "quadcopter").length, 3);
});

test("work trucks can be found by job or legacy name without changing fleet IDs", () => {
  for (const [id, model, original, job] of [
    ["stage-heavy-truck-01", "Dry Van Semi", "Heavy truck 01", "pallets"],
    ["stage-heavy-truck-02", "Auto Transporter", "Heavy truck 02", "car hauler"],
    ["stage-heavy-truck-03", "Bucket Truck", "Heavy truck 03", "aerial lift"],
    ["stage-medium-truck", "Box Truck", "Medium truck", "parcel"],
  ]) {
    const entry = entries.find(entry => entry.id === id);
    assert.equal(entry.name, model);
    assert.equal(entry.craft.label, model);
    for (const query of [model, original, job]) assert.deepEqual(matching("trucks", "", "", query), [id], query);
  }
});

test("Coast 86 searches lead to the BRZ garage without separate fleet cars", () => {
  const brz = { id: "brz", vehicle: "brz", name: "BRZ", role: "dps" };
  const cars = vehicleDirectory([...heroes, brz], stagingTestVehicles, installed);
  assert.ok(!cars.some(car => car.id.startsWith("stage-coast-86-")));
  for (const query of ["Coast 86", "GT86", "FR-S", "Rocket Bunny V1", "Rocket Bunny V2"]) {
    const { results } = vehicleResults(cars, "cars", { group: "Sports cars", access: "", query });
    assert.deepEqual(results.map(({ id, access }) => [id, access]), [["brz", "garage"]], query);
  }
});

test("counts keep the opposite filter and search, including zero matches", () => {
  const { groups, accessModes, results } = search("sea", "Kayaks", "trial");
  assert.deepEqual(results, []);
  assert.equal(groups.find(option => option.value === "Naval").count, 1);
  assert.equal(accessModes.find(option => option.value === "preview").count, 2);
  for (const category of ["all", "cars", "suvs", "trucks", "air", "sea"]) {
    const { groups, accessModes, results } = search(category, "", "", "a");
    for (const options of [groups, accessModes]) {
      assert.equal(options[0].count, results.length);
      assert.equal(options.slice(1).reduce((total, item) => total + item.count, 0), results.length);
    }
  }
});

test("fleet portraits decode independently with unique artwork and transparent margins", async () => {
  const hashes = new Set();
  let bytes = 0;
  for (const {id} of stagingTestVehicles) {
    // The licensed release model remains private; the card uses a neutral profile.
    if (id === "stage-silverado-ambulance") continue;
    const file = new URL("../public/images/fleet/" + id + ".webp", import.meta.url);
    bytes += statSync(file).size;
    const {data, info} = await sharp(fileURLToPath(file)).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    assert.deepEqual([info.width, info.height], [256, 150], id);
    let covered = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if (data[(y * info.width + x) * 4 + 3] < 16) continue;
        assert.ok(x > 0 && x < info.width - 1 && y > 0 && y < info.height - 1, id);
        covered++;
      }
    }
    assert.ok(covered > 600, id);
    const digest = createHash("sha256").update(data).digest("hex");
    assert.ok(!hashes.has(digest), id + " duplicates another portrait");
    hashes.add(digest);
  }
  assert.ok(bytes < 264190, "keep the complete set smaller than the former sheet");
});

test("all garage models have a factory WebP with the same framing", async () => {
  const vehicles = ["ae86","brz","camaro","supra","mini","charger70","skyline34","cx30","landcruiser",
    "fortuner","sierra","tank","enforcer","interceptor","timecar","hawaii-rescue","louisiana"];
  for (const model of vehicles) {
    const image = sharp(fileURLToPath(new URL("../public/images/heroes/" + model + ".webp", import.meta.url)));
    const { width, height, hasAlpha } = await image.metadata();
    assert.deepEqual([width, height, hasAlpha], [320, 216, true], model);
    const { channels } = await image.stats();
    assert.ok(channels[3].max === 255 && channels[3].min === 0, model);
  }
});
