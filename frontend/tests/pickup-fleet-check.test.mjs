import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { auditF150Bed } from "./helpers/f150-bed-clearance.mjs";
import { checkRoadModel, reserveFleetPortrait } from "../src/game/preview/fleetCheck.ts";
import { singleCabFordId, stagingTestVehicle, workshopMetadata, workshopTrucks } from "../src/vehicles/stagingTestVehicles.ts";
import distance from "../scripts/staging-pickup-distance.json" with {type:"json"};
import centers from "../src/game/preview/roadCenters.json" with {type:"json"};

const tacoma = "review-tacoma-single-cab";
test("the F-150 has its own measured fit and never borrows a Tacoma portrait", () => {
  const slots = new Set();
  const ford = reserveFleetPortrait(singleCabFordId, slots);
  assert.equal(ford.id, "review-cars3-ford-f-150-raptor");
  assert.equal(ford.index, -1);
  assert.equal(slots.size, 0);
  assert.deepEqual(centers[ford.sha256], [-.004252, .96841, -.001578]);
  for (const {id} of workshopTrucks) reserveFleetPortrait(id, slots);
  assert.equal(slots.size, 3);
  assert.deepEqual(workshopTrucks.filter(t=>workshopMetadata.get(t.id).index===-1).map(t=>t.id).sort(),
    [singleCabFordId,"review-f450-platinum","review-cars3-2021-ram-1500-trx","review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew"].sort());
  assert.throws(() => reserveFleetPortrait(tacoma, slots), /Duplicate portrait/);
  assert.throws(() => reserveFleetPortrait("unknown", slots), /Missing model metadata/);
});

// Hosted jobs without the private GLB still gate any asset swap. Re-run the
// actual bed audit before advancing this independently reviewed release pin.
test("the F-150 bed release remains independently reviewed", () => {
  const ford = reserveFleetPortrait(singleCabFordId, new Set());
  assert.equal(ford.sha256, "49ff81ac53fb66616782af03f6c00ea4c105376134c1c93e449be03361240f77");
  assert.equal(ford.size, 15375836);
});

// Keep both Crew Cab tiers on the same reviewed bed even in CI without model access.
test("Ridge 62 uses the repaired Crew Cab bed in the garage and at distance", () => {
  const id = "review-f150-raptor-crew";
  const near = reserveFleetPortrait(id, new Set());
  const road = distance.find(row => row.id === id);
  assert.equal(near.sha256, "1147a416863930689009ac2d6d82da1e8ad7812200c1b19f80182e2561e6c553");
  assert.equal(near.size, 16235080);
  assert.deepEqual(centers[near.sha256], [-.004252, .96841, -.001578]);
  assert.equal(road.sha256, "ca3adcee1cf90b43746b3c9d91011f70ccf11f5098da4e09a3a919d62ebf71b4");
  assert.equal(road.size, 9230412);
});

test("the neutral Ford profile cannot excuse a broken sheet index on another truck", () => {
  const truck = workshopMetadata.get(tacoma);
  const saved = truck.index;
  try {
    for (const index of [-1, 5, NaN]) {
      truck.index = index;
      assert.throws(() => reserveFleetPortrait(tacoma, new Set()), /Missing portrait slot/);
    }
  } finally { truck.index = saved; }
});

for (const [id, file, windows, paintedParts, headlights, brakes, far] of [
  ["review-colorado-z71", process.env.AVENSKY_COLORADO_GLB, 3, 5, 458, 614],
  ["review-silverado-centennial", process.env.AVENSKY_CENTENNIAL_GLB, 1, 3, 232, 412],
  ["review-f150-raptor-crew", process.env.AVENSKY_RAPTOR_CREW_GLB, 1, 1, 222, 140],
  ["review-f150-raptor-crew", process.env.AVENSKY_RAPTOR_CREW_DISTANCE_GLB, 1, 1, 222, 140, true],
  ["review-f450-platinum", process.env.AVENSKY_F450_GLB, 1, 2, 120, 410],
  ["review-cars3-2021-ram-1500-trx", process.env.AVENSKY_TRX_GLB, 1, 3, 359, 1721],
  ["review-cars3-2021-ram-1500-trx", process.env.AVENSKY_TRX_DISTANCE_GLB, 1, 3, 137, 379, true],
  [singleCabFordId, process.env.AVENSKY_STREET_F150_GLB, 1, 1, 222, 140],
  [tacoma, process.env.AVENSKY_STREET_TACOMA_GLB, 5, 15, 2488, 1608],
]) {
  if (!file) continue;
  test(id + (far ? " driving" : "") + " released model passes its own rig, finishes, headlight and brake checks", async () => {
    const row = far ? distance.find(r=>r.id===id) : reserveFleetPortrait(id, new Set());
    const bytes = await readFile(file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256);
    const {scene} = await loadVehicleGeometry(bytes);
    if (id === singleCabFordId) {
      const bed = auditF150Bed(scene);
      assert.equal(bed.cases.length, 24);
    }
    const vehicle = stagingTestVehicle(id);
    scene.position.x = .02;
    assert.throws(() => checkRoadModel(scene, vehicle), /dimensions differ/);
    scene.position.x = 0;
    assert.deepEqual(checkRoadModel(scene, vehicle), {
      wheels:4, windows, paintedParts, finishes:4, trophy:false, optics:{ok:true, headlights, brakes},
    });
  });
}
