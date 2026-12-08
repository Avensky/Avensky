import assert from "node:assert/strict";
import test from "node:test";
import { layoutJSON, parseLayoutText, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { generateChunk, previewChunk, readChunkPlan } from "../src/worldBuilder/generation/chunkPlan.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { isWaterRegion, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { waterfrontDistrict } from "../src/worldBuilder/generation/waterfrontDistrict.ts";
import { workingHarbor } from "../src/worldBuilder/generation/workingHarbor.ts";
import { stagingCraftModels } from "../src/vehicles/stagingCraftModels.ts";
import controls from "../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import harbor from "../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json" with { type: "json" };

const fleets = {
  "cruise-terminal": ["stage-celebrity-cruise", "harbor-liner"],
  "cargo-terminal": ["stage-container-ship"],
  "fishing-harbor": ["stage-fishing-boat-fbx", "stage-fishing-boat-glb", "stage-boa-activity-trawler"],
  "superyacht-quay": ["stage-marina-stepped-glass-superyacht", "stage-frickies-yacht", "stage-yacht", "stage-marina-flybridge-cruiser"],
};
// The hull must fit past loading arms. A ship’s full visual silhouette may overhang them.
const profiles = new Map(controls.filter(craft => craft.motion === "boat").map(craft => [craft.id, craft]));
const catalog = new Map(stagingCraftModels.map(model => [model.placement.id, model.placement]));
// The native Harbor Loop liner is static scenery with its own geometry and stepped hull.
const passengerLiner = harbor.authored_layout.objects.find(item => item.piece === "harbor-liner");
catalog.set(passengerLiner.piece, passengerLiner);
const nativeBeam = Math.max(...passengerLiner.parts.filter(p => p.solid !== false).map(p => p.size[0] * passengerLiner.size[0]));
profiles.set(passengerLiner.piece, { dimensions:[34,56,204], boardingBeam:nativeBeam, draft:6, modelYaw:0 });
const seeds = [0, 17, 0xffffffff];
const vessels = layout => layout.objects.filter(item => profiles.has(item.piece));
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < .001, label + ": " + actual + " vs " + expected);

function bounds({ position:[x,,z], size:[width,,length], yaw }) {
  const angle = yaw * Math.PI / 180;
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const dx = (width*c + length*s)/2, dz = (width*s + length*c)/2;
  return { x0:x-dx, x1:x+dx, z0:z-dz, z1:z+dz };
}

function overlaps(a, b) {
  return a.x0 < b.x1 - .001 && b.x0 < a.x1 - .001 && a.z0 < b.z1 - .001 && b.z0 < a.z1 - .001;
}

function clearWater(objects, floor, envelope, keel, waterY, label) {
  // Check complete depth extrema against collision triangles, including tile seams,
  // then require continuous water and a bed throughout the berth and swept route.
  const { x0, x1, z0, z1 } = envelope;
  const span = floor.footprint((x0+x1)/2, (z0+z1)/2, x1-x0, z1-z0, 0);
  assert.ok(span && keel - span.high >= .35, label + " under-keel clearance");
  const intervals = Math.ceil((x1-x0)/10);
  for (let step=0; step<=intervals; step++) for (const z of [z0, (z0+z1)/2, z1]) {
    const x = x0 + (x1-x0) * step / intervals;
    assert.ok(Number.isFinite(floor(x,z)), label + " missing channel bed");
    close(waterSurfaceAt(objects,x,z) ?? -Infinity, waterY, label + " water surface");
  }
}

test("working harbor presets preserve the catalog ships, authored art scale and correct bow direction", () => {
  for (const [style, expected] of Object.entries(fleets)) for (const seed of seeds) {
    const doc = workingHarbor(style, seed), boats = vessels(doc);
    for (const piece of expected) assert.equal(boats.filter(o => o.piece === piece).length, 1, style + " " + piece);
    if (style === "cruise-terminal") {
      const pier = doc.objects.find(o => o.id === "harbor-pier-1");
      const installed = boats.find(o => o.piece === passengerLiner.piece);
      assert.deepEqual(installed.parts, passengerLiner.parts, "retain the nine native hull and deck collision sections");
      const sides = boats.map(o => Math.sign(o.position[2] - pier.position[2]));
      assert.deepEqual(sides.sort(), [-1,1], "one full-size liner on each side");
    }
    for (const [otherStyle, otherFleet] of Object.entries(fleets)) {
      if (otherStyle !== style) assert.ok(boats.every(boat => !otherFleet.includes(boat.piece)), style + " fleet mix");
    }
    for (const boat of boats) {
      const profile = profiles.get(boat.piece);
      const model = catalog.get(boat.piece);
      assert.deepEqual(boat.size, model.size, boat.id + " visual envelope");
      assert.equal(((boat.yaw - profile.modelYaw) % 360 + 360) % 360, 90, boat.id + " actual bow faces the seaward end");
      const b = bounds(boat);
      close(b.x1 - b.x0, profile.dimensions[2], boat.id + " fitted length along pier");
      assert.ok(b.z1 - b.z0 >= profile.dimensions[0] - .001, boat.id + " outriggers and upper decks fit");
      const waterY = waterSurfaceAt(doc.objects, boat.position[0], boat.position[2]);
      assert.ok(Number.isFinite(waterY));
      close(waterY - boat.position[1], profile.draft, boat.id + " authored waterline");
      assert.ok(boat.solid && boat.parts.some(part => part.solid !== false), boat.id + " solid hull");
    }
  }
});

test("the entire side-tied ship clears its berth and a full ship length of departure water", () => {
  for (const style of Object.keys(fleets)) for (const seed of seeds) {
    const doc = workingHarbor(style, seed), boats = vessels(doc);
    const floor = landSurvey(doc.objects), waters = doc.objects.filter(isWaterRegion);
    for (const boat of boats) {
      const box = bounds(boat);
      const owner = doc.groups.find(group => group.objectIds.includes(boat.id));
      assert.ok(owner, boat.id + " editable berth");
      const piers = doc.objects.filter(o => o.piece === "pier" && owner.objectIds.includes(o.id));
      const quay = piers.find(o => {
        const p = bounds(o);
        return p.x0 <= box.x0 && p.x1 >= box.x1 && (p.z1 <= box.z0 || p.z0 >= box.z1);
      });
      assert.ok(quay, boat.id + " lays alongside a continuous quay");
      const pier = bounds(quay), fenderGap = Math.max(box.z0-pier.z1, pier.z0-box.z1);
      assert.ok(fenderGap > .05 && fenderGap <= 3, boat.id + " distance from pier to visual beam " + fenderGap);
      const waterY = waterSurfaceAt(waters, boat.position[0], boat.position[2]);
      const departure = { ...box, x1: box.x1 + profiles.get(boat.piece).dimensions[2] };
      clearWater(waters, floor, departure, boat.position[1], waterY, boat.id);
      // Rotating the visually widest extremity must also fit beyond the pier heads.
      const radius = Math.hypot(box.x1-box.x0, box.z1-box.z0)/2;
      const turnStart = Math.max(...doc.objects.filter(o => o.piece === "pier").map(o => bounds(o).x1)) + 2;
      const turning = {x0:turnStart, x1:turnStart+2*radius, z0:boat.position[2]-radius, z1:boat.position[2]+radius};
      clearWater(waters, floor, turning, boat.position[1], waterY, boat.id + " turning area");
      for (const other of boats) {
        if (boat === other) continue;
        assert.ok(!overlaps(departure, bounds(other)) && !overlaps(turning, bounds(other)), boat.id + " obstructed by " + other.id);
      }
      const profile = profiles.get(boat.piece);
      const [hullWidth,,length] = profile.dimensions;
      const beam = profile.boardingBeam ?? hullWidth;
      const hullLane = {x0:boat.position[0]-length/2, x1:boat.position[0]+length*1.5,
        z0:boat.position[2]-beam/2, z1:boat.position[2]+beam/2};
      const landings = doc.objects.filter(o => owner.objectIds.includes(o.id) && o.id.startsWith("harbor-landing-"));
      assert.ok(landings.some(o => {
        const a = bounds(o), gap = Math.max(hullLane.z0-a.z1, a.z0-hullLane.z1);
        return a.x0 < boat.position[0] && a.x1 > boat.position[0] && gap > .1 && gap < 1;
      }), boat.id + " reachable from its midships boarding arm");
      for (const item of doc.objects.filter(o => o.solid && !o.terrain && !profiles.has(o.piece))) {
        for (const part of item.parts.filter(p => p.solid !== false)) {
          const p = partTransform(item,part);
          if (p.position[1] + p.size[1]/2 < boat.position[1]) continue;
          const extent = bounds({...p, yaw:p.yaw*180/Math.PI});
          const lane = item.id.startsWith("harbor-landing-") ? hullLane : departure;
          assert.ok(!overlaps(lane, extent) && !overlaps(turning, extent), boat.id + " maneuver crosses " + item.id);
        }
      }
    }
  }
});

test("the editor can replay, save, and append all four harbors without duplicate water or lost berth groups", () => {
  for (const style of Object.keys(fleets)) {
    const plan = readChunkPlan(JSON.stringify({version:1, recipe:{kind:"waterfront",style,seed:17},
      side:"East", anchor:null, connect:false}));
    const source = generateChunk(plan.recipe);
    assert.deepEqual(source, waterfrontDistrict(style, 17));
    assert.deepEqual(source, workingHarbor(style, 17));
    assert.deepEqual(parseLayoutText(layoutJSON(source)), source);
    assert.ok(checkLiveDistrict(source).bytes < 1024*1024);
    const {doc,id,shift} = previewChunk(harbor.authored_layout,plan,harbor);
    const waters = doc.objects.filter(isWaterRegion);
    for (const boat of vessels(source)) {
      const moved = doc.objects.find(item => item.id === id + "-" + boat.id);
      assert.ok(moved && moved.solid, boat.id + " appended");
      assert.deepEqual(moved.position, boat.position.map((v,i) => v+shift[i]));
      const owner = source.groups.find(group => group.objectIds.includes(boat.id));
      assert.ok(doc.groups.find(group => group.id === id + "-" + owner.id)?.objectIds.includes(moved.id));
      const [x,keel,z] = moved.position, waterLayers = waters.filter(o => waterSurfaceAt([o],x,z) !== null);
      assert.equal(waterLayers.length, 1, boat.id + " lands in a single water surface");
      close(waterSurfaceAt(waterLayers,x,z) - keel, profiles.get(boat.piece).draft, boat.id + " appended waterline");
    }
  }
});
