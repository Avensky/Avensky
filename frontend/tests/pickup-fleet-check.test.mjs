import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { auditF150Bed } from "./helpers/f150-bed-clearance.mjs";
import { hidePickupProps, pickupEquipment } from "../src/vehicles/cosmetics/pickupEquipment.ts";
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
  assert.deepEqual([...slots], ["/textures/vehicles/portraits/review-cars3-ford-f-150-raptor.webp"]);
  assert.deepEqual(centers[ford.sha256], [-.004252, .96841, -.001578]);
  for (const {id} of workshopTrucks) if (id !== singleCabFordId) reserveFleetPortrait(id, slots);
  assert.equal(slots.size, workshopTrucks.length);
  assert.deepEqual(workshopTrucks.filter(t=>workshopMetadata.get(t.id).index===-1).map(t=>t.id).sort(),
    [singleCabFordId,"review-f450-platinum","review-cars3-2021-ram-1500-trx","review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew","review-lightbody-85","review-valley-32","review-tactical-44","review-s730-2016","review-vito-ambulance","review-shvan-92"].sort());
  assert.throws(() => reserveFleetPortrait(tacoma, slots), /Duplicate portrait/);
  assert.throws(() => reserveFleetPortrait("unknown", slots), /Missing model metadata/);
});

test("the tactical transport has a measured chassis center and a dedicated profile", () => {
  const row = reserveFleetPortrait("review-tactical-44", new Set());
  assert.equal(row.index, -1);
  assert.deepEqual(centers[row.sha256], [0, 1.474555, .000169]);
  assert.deepEqual(row.dimensions, [3.10112, 2.94911, 7.38386]);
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

test("the Tacoma has its own exact portrait path independent of legacy sheet coordinates", () => {
  const paths = new Set();
  reserveFleetPortrait(tacoma, paths);
  assert.deepEqual([...paths], ["/textures/vehicles/portraits/review-tacoma-single-cab.webp"]);
});

for (const [id, file, windows, paintedParts, headlights, brakes, far] of [
  ["review-valley-32", process.env.AVENSKY_VALLEY_GLB, 1, 1, 100, 114],
  ["review-vito-ambulance", process.env.AVENSKY_VITO_GLB, 2, 1, 304, 618],
  ["review-shvan-92", process.env.AVENSKY_SHVAN_GLB, 4, 3, 32, 152],
  ["review-s730-2016", process.env.AVENSKY_S730_GLB, 1, 4, 166, 2352],
  ["review-tactical-44", process.env.AVENSKY_TACTICAL_GLB, 5, 5, 8, 14],
  ["review-lightbody-85", process.env.AVENSKY_LIGHTBODY_GLB, 3, 6, 22, 24],
  ["review-colorado-z71", process.env.AVENSKY_COLORADO_GLB, 3, 5, 458, 614],
  ["review-silverado-centennial", process.env.AVENSKY_CENTENNIAL_GLB, 1, 3, 232, 412],
  ["review-f150-raptor-crew", process.env.AVENSKY_RAPTOR_CREW_GLB, 1, 1, 222, 144],
  ["review-f150-raptor-crew", process.env.AVENSKY_RAPTOR_CREW_DISTANCE_GLB, 1, 1, 222, 144, true],
  ["review-f450-platinum", process.env.AVENSKY_F450_GLB, 1, 2, 120, 410],
  ["review-cars3-2021-ram-1500-trx", process.env.AVENSKY_TRX_GLB, 1, 3, 359, 1721],
  ["review-cars3-2021-ram-1500-trx", process.env.AVENSKY_TRX_DISTANCE_GLB, 1, 3, 137, 379, true],
  [singleCabFordId, process.env.AVENSKY_STREET_F150_GLB, 1, 1, 222, 144],
  [tacoma, process.env.AVENSKY_STREET_TACOMA_GLB, 5, 15, 2488, 1608],
]) {
  if (!file) continue;
  test(id + (far ? " driving" : "") + " released model passes its own rig, finishes, headlight and brake checks", async () => {
    const row = far ? distance.find(r=>r.id===id) : reserveFleetPortrait(id, new Set());
    const bytes = await readFile(file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256);
    const {scene} = await loadVehicleGeometry(bytes);
    if (id === "review-lightbody-85") {
      const fits=pickupEquipment(id);
      for (let mask=0;mask<8;mask++) {
        const copy=scene.clone(true);
        const removed=fits.filter((_,i)=>mask&(1<<i)).map(f=>f.slot);
        const release=hidePickupProps(copy,id,removed);
        for (const {node,slot} of fits) {
          assert.equal(copy.getObjectByName(node).visible,!removed.includes(slot));
          assert.equal(scene.getObjectByName(node).visible,true);
        }
        let visible=true;
        copy.getObjectByName("LB85_Bed_Bar_Spotlights").traverseAncestors(parent=>visible &&= parent.visible);
        assert.equal(visible,!removed.includes("bedBar"));
        release();
        for (const {node} of fits) assert.ok(copy.getObjectByName(node).visible);
      }
    }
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

import { Group, SpotLight } from "three";
import { applyHeadlightBeam } from "../src/vehicles/tools/headlightBeam.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { bindLightbodySuspension } from "../src/vehicles/lightbody/suspension.mjs";
import { bindFocus, distribution } from "../src/vehicles/lightbody/focus.mjs";
import { radiansForSpeed } from "../src/vehicles/lightbody/instruments.mjs";

test("Lightbody keeps the approved fit, MPH calibration and two distinct beam patterns", () => {
  const row = workshopMetadata.get("review-lightbody-85");
  assert.equal(row.sha256, "69f07e13d3da4405e322ad55f9950db6137557cce96d3e6be13bb8537852d841");
  assert.equal(row.size, 3077256);
  assert.ok(distribution(0, -.44, false) < .10);
  assert.ok(distribution(0, -.045, true) > 2 * distribution(0, -.045, false));
  for (const mph of [0, 20, 40, 60, 80]) {
    assert.ok(Math.abs(radiansForSpeed(mph * .44704) * 180 / Math.PI - (150 + 3 * mph)) < .0001);
  }
});

test("the preview refreshes steady lights after the per-copy equipment fit changes", async () => {
  const source = await readFile(new URL("../src/game/preview/GarageFleetPreview.tsx", import.meta.url), "utf8");
  const fit = source.indexOf("const portraitKey = useTrialPaint(");
  const update = source.indexOf("lampDraw.current?.update(");
  assert.ok(fit >= 0 && update > fit);
  const dependencies = source.slice(update).match(/\},\s*\[([^\]]*)\]\s*\)/)?.[1];
  assert.match(dependencies, /\bportraitKey\b/);
});

test("the two road projectors restore their low beams after a flash and a power cycle", () => {
  const pair = [-1, 1].map(side => {
    const light = new SpotLight(0xfff3dd, 1400, 78);
    light.position.set(.52 * side, .856, 2.29);
    light.target.position.copy(light.position);
    light.target.position.y -= 1.2;
    light.target.position.z += 32;
    return light;
  });
  const focus = bindFocus(pair);
  function set(on, high) {
    focus.apply(true, high);
    for (const light of pair) applyHeadlightBeam(light, on, high);
    assert.equal(pair[0].map, pair[1].map);
    for (const light of pair) {
      assert.equal(light.intensity, !on ? 0 : high ? 2520 : 1400);
      assert.equal(light.distance, high ? 117 : 78);
      assert.equal(light.shadow.autoUpdate, on);
      const rise = light.target.position.y - light.position.y;
      assert.ok(Math.abs(rise - (high ? .05 : -1.2)) < 1e-6);
    }
    return pair[0].map;
  }
  const low = set(true, false);
  const high = set(true, true);
  assert.notEqual(high, low);
  set(false, false);
  assert.equal(set(true, false), low);
  assert.equal(set(true, true), high);
  focus.dispose();
  for (const light of pair) {
    assert.equal(light.map, null);
    light.dispose();
  }
});

test("Lightbody steel regions, moving hubs, separate optics and reset survive garage departure",
  { skip: !process.env.AVENSKY_LIGHTBODY_GLB }, async () => {
  const id = "review-lightbody-85";
  const {scene} = await loadVehicleGeometry(await readFile(process.env.AVENSKY_LIGHTBODY_GLB));
  const root = scene.clone(true), axles = new Group();
  const rolling = normalizedWheels(root, stagingTestVehicle(id), axles);
  const rig = bindLightbodySuspension(root, rolling);
  assert.ok(rig);
  const restore = prepareTrialSurfaces(id, root, axles);
  const draw = prepareReviewLampDraw(id, root);
  const metal = ["Guard_Brushed_hardware", "Bed_Bar_Brushed_hardware", "Steps_Brushed_hardware", "Exhaust_Trim"];
  for (const tag of metal) {
    const m = root.getObjectByName("LB85_" + tag);
    assert.equal(m.geometry.attributes.lbSteel.count, m.geometry.attributes.position.count);
    assert.ok(!scene.getObjectByName(m.name).geometry.attributes.lbSteel);
  }
  const lens = key => root.getObjectByName("LB85_" + key).material;
  draw.update(VehicleFlags.HEADLIGHTS, 0);
  assert.equal(lens("Cab_Tail").emissiveIntensity, .88);
  // Enable high beams with the bar removed. Reinstall it without touching
  // any controls and replay the identical state, as in the parked viewer.
  const refit = hidePickupProps(root, id, ["bedBar"]);
  const high = () => draw.update(VehicleFlags.BLINKER_LEFT, 8 | SERVICE_BRAKE_LAMP, .1, true, 12);
  high();
  assert.ok(lens("Cab_Headlamp").emissive.r > 0);
  assert.equal(lens("Bed_Bar_Spotlights").emissive.r, 0);
  refit();
  high();
  assert.ok(lens("Bed_Bar_Spotlights").emissive.r > 0);
  assert.ok(lens("Cab_Tail").emissiveIntensity > 4);
  assert.ok(lens("Cab_Reverse").emissiveIntensity > 0);
  assert.equal(lens("Cab_Rear_signal").filter(m => m.emissiveIntensity > 0).length, 1);
  draw.update(0, 0);
  assert.equal(lens("Cab_Reverse").emissiveIntensity, 0);
  assert.equal(lens("Cab_Tail").emissiveIntensity, 0);
  for (const {pivot, spin} of rolling) {
    pivot.position.y += pivot.position.x < 0 ? -.08 : .11;
    spin.rotation.x = .6;
    rig.sample(pivot);
  }
  rig.update();
  for (const {spin} of rolling) assert.equal(spin.rotation.x, .6);
  draw.dispose();
  restore();
  rig.dispose();
  for (const tag of metal) {
    const m = root.getObjectByName("LB85_" + tag), original = scene.getObjectByName(m.name);
    assert.equal(m.geometry, original.geometry);
    assert.equal(m.material, original.material);
  }
});
