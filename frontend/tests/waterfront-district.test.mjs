import assert from "node:assert/strict";
import test from "node:test";
import harborMap from "../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json" with {type:"json"};
import { emptyLayout, footprint, layoutJSON, parseLayoutText, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { generateChunk, readChunkPlan } from "../src/worldBuilder/generation/chunkPlan.ts";
import { DOCK_DEPTH } from "../src/worldBuilder/generation/coastalTerrain.ts";
import { placeLandscape } from "../src/worldBuilder/generation/landscapePlacement.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { checkLiveDistrict } from "../src/worldBuilder/generation/liveDistrict.ts";
import { footprintObstacle } from "../src/worldBuilder/generation/westRidgeApproach.ts";
import { isWaterRegion, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { isMooredMarinaBoat } from "../src/worldBuilder/props/sceneryDetail.ts";
import { waterfrontDistrict } from "../src/worldBuilder/generation/waterfrontDistrict.ts";

const styles = ["yacht-basin", "marina-cove", "dune-beach"];
const seeds = [0, 23, 4294967295];
const seaLevel = -2;

function objectNamed(objects, id) {
  const result = objects.find(item => item.id === id);
  assert.ok(result, id);
  return result;
}

function worldPoint(item, [u, v, w]) {
  const a = item.yaw * Math.PI / 180;
  return [
    item.position[0] + u * item.size[0] * Math.cos(a) + w * item.size[2] * Math.sin(a),
    item.position[1] + v * item.size[1],
    item.position[2] - u * item.size[0] * Math.sin(a) + w * item.size[2] * Math.cos(a),
  ];
}

function inPart(x, z, part) {
  const a = part.yaw;
  const dx = x - part.position[0], dz = z - part.position[2];
  return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= part.size[0] / 2 + 1e-7
    && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= part.size[2] / 2 + 1e-7;
}

test("each waterfront saves its seed, collision geometry and spawn positions within the live limits", () => {
  for (const style of styles) {
    const first = waterfrontDistrict(style, 23);
    assert.deepEqual(waterfrontDistrict(style, 23), first, style);
    assert.deepEqual(parseLayoutText(layoutJSON(first)), first);
    assert.equal(first.base, "replace");
    assert.equal(first.repeat, false);
    assert.equal(first.ground, false);
    assert.ok(first.spawns.length >= 2, style + " road access");
    for (const seed of seeds) {
      const draft = waterfrontDistrict(style, seed);
      assert.equal(new Set(draft.objects.map(item => item.id)).size, draft.objects.length);
      const { pieces, bytes } = checkLiveDistrict(draft);
      assert.ok(pieces <= 2048 && bytes <= 1024 * 1024);
    }
    // A changed label alone is not a different waterfront.
    assert.notDeepEqual(waterfrontDistrict(style, 0).objects, first.objects, style);
  }
});

test("the sand and park have real, matching surfaces from the upland through the waterline", () => {
  const outlines = [];
  for (const style of styles) {
    const { objects } = waterfrontDistrict(style, 23);
    const beach = objectNamed(objects, "waterfront-beach");
    const park = objectNamed(objects, "waterfront-park");
    const bed = objectNamed(objects, "waterfront-bed");
    assert.equal(beach.terrain.surface, "sand");
    assert.equal(park.terrain.surface, "grass");
    assert.ok(beach.solid && park.solid && bed.solid);
    for (const patch of [beach, park, bed]) {
      const support = landSurvey([patch]);
      for (const uvw of patch.terrain.points) {
        const [x, y, z] = worldPoint(patch, uvw);
        assert.ok(Math.abs(support(x, z) - y) < 1e-4, patch.id + " collider at " + [x, z]);
      }
    }
    const elevations = beach.terrain.points.map(point => worldPoint(beach, point)[1]);
    assert.ok(Math.min(...elevations) < seaLevel && Math.max(...elevations) > seaLevel);
    const land = landSurvey([park, beach, bed]);
    const shoreline = [];
    for (const z of [-80, -40, 0, 40, 80]) {
      // Walk a cross-section of the physical ground until it crosses mean water.
      let wetX;
      for (let x = -70; x <= 83; x += .5) {
        const top = land(x, z);
        assert.ok(Number.isFinite(top), style + " missing physical ground at " + [x, z]);
        if (top <= seaLevel) { wetX = x; break; }
      }
      assert.ok(Number.isFinite(wetX), style + " shoreline at z=" + z);
      shoreline.push(wetX);
    }
    outlines.push(JSON.stringify(shoreline));
  }
  assert.equal(new Set(outlines).size, 3, "styles have distinct physical shoreline profiles");
});

test("each style reserves a deep, unobstructed approach to the open water", () => {
  for (const style of styles) for (const seed of seeds) {
    const { objects } = waterfrontDistrict(style, seed);
    const regions = objects.filter(isWaterRegion);
    assert.ok(regions.length > 0 && regions.every(item => !item.solid));
    const seafloor = landSurvey(objects);
    const obstacles = objects.filter(item => item.solid && !item.terrain)
      .flatMap(item => item.parts.filter(part => part.solid !== false)
        .map(part => [item, partTransform(item, part)]));
    const channel = style === "dune-beach" ? [84, 90, 96, 102, 109] : [156, 162, 168, 174, 181];
    for (let z = -100; z <= 100; z += 4) for (const x of channel) {
      const water = waterSurfaceAt(regions, x, z);
      assert.equal(water, seaLevel, style + " disconnected water at " + [x, z]);
      assert.ok(water - seafloor(x, z) > 2, style + " shallow fairway at " + [x, z]);
      for (const [item, part] of obstacles) {
        if (part.position[1] + part.size[1] / 2 >= water - 2) {
          assert.ok(!inPart(x, z, part), style + " fairway obstructed by " + item.id);
        }
      }
    }
  }
});

test("the yacht basin, small-boat cove and dune beach give the fleet different mooring arrangements", () => {
  const fingers = [], fleets = [];
  for (const style of styles) {
    const { objects } = waterfrontDistrict(style, 23);
    const docks = objects.filter(item => item.id.startsWith("waterfront-finger-"));
    const boats = objects.filter(item => item.piece.startsWith("stage-marina-"));
    fingers.push(docks.length);
    fleets.push(boats.length);
    const ground = landSurvey(objects);
    for (const [index, item] of boats.entries()) {
      const [x, keel, z] = item.position;
      const bottom = ground.footprint(x, z, item.size[0], item.size[2], item.yaw);
      assert.ok(bottom && keel - bottom.high > .35, item.id + " grounded");
      for (const other of [...boats.slice(index + 1), ...objects.filter(o => o.piece === "pier")]) {
        const a = bounds(item), b = bounds(other);
        assert.ok(a.x1 < b.x0 || b.x1 < a.x0 || a.z1 < b.z0 || b.z1 < a.z0,
          item.id + " overlaps " + other.id);
      }
      for (const [x, z] of footprint(item)) {
        assert.equal(waterSurfaceAt(objects, x, z), seaLevel, item.id + " over dry land");
      }
    }
    if (style === "dune-beach") {
      assert.equal(boats.length, 0);
      assert.ok(objects.every(item => item.piece !== "pier" && item.piece !== "floating-gangway"));
    } else {
      const gangway = objectNamed(objects, "waterfront-gangway");
      assert.ok(gangway.solid && gangway.terrain);
    }
  }
  assert.ok(fingers[0] > fingers[1] && fingers[0] > 1);
  assert.ok(fleets[0] > fleets[1] && fleets[1] > 0);
});

function bounds(item) {
  const points = footprint(item), xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return {x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs)};
}

test("each named main dock owns twenty occupied slips, evenly divided across its two edges", () => {
  for (const style of ["yacht-basin", "marina-cove"]) {
    let previous;
    for (const seed of seeds) {
      const {objects, groups} = waterfrontDistrict(style, seed);
      const rows = groups.filter(g => g.parentId === "waterfront-slips");
      assert.deepEqual(rows.map(g => g.name), style === "yacht-basin" ? ["Dock A","Dock B","Dock C"] : ["Dock A","Dock B"]);
      const arrangement = [];
      for (const row of rows) {
        assert.equal(row.kind, "block");
        const members = row.objectIds.map(id => objectNamed(objects, id));
        const walk = objectNamed(members, row.id + "-walk");
        const boats = members.filter(o => o.piece.startsWith("stage-marina-"));
        const fingers = members.filter(o => o.id.startsWith("waterfront-finger-"));
        assert.equal(members.length, 31);
        assert.equal(fingers.length, 10);
        assert.equal(boats.length, 20);
        for (const side of [-1,1]) {
          const berths = boats.filter(o => Math.sign(o.position[2]-walk.position[2]) === side);
          assert.equal(berths.length, 10);
          assert.ok(new Set(berths.map(o => o.piece)).size >= 4);
          assert.ok(berths.some(o => o.piece.includes("catamaran")) && berths.some(o => o.piece.includes("cruiser")));
        }
        arrangement.push(boats.map(o => o.piece));
      }
      assert.ok(!previous || JSON.stringify(arrangement) !== JSON.stringify(previous), "seed changes slip assignments");
      previous = arrangement;
      const kayaks = objects.filter(o => o.piece.includes("kayak"));
      assert.equal(kayaks.length, style === "marina-cove" ? 2 : 0);
    }
  }
});

test("every occupied finger berth can back out, turn, and reach the entrance fairway", () => {
  // Cover every fleet rotation, including both end rows and the two kayak slips.
  for (const style of ["yacht-basin", "marina-cove"]) for (let seed = 0; seed < 10; seed++) {
    const {objects, groups} = waterfrontDistrict(style, seed);
    const pontoon = objectNamed(objects, "waterfront-pontoon"), quay = bounds(pontoon);
    const hulls = objects.filter(o => o.piece.startsWith("stage-marina-"));
    const floor = landSurvey(objects), waters = objects.filter(isWaterRegion);
    const obstacles = [...objects.filter(o => o.piece === "pier"), ...hulls].map(o => ({id:o.id, box:bounds(o)}));
    function clear(boat, x0, x1, z0, z1) {
      for (const {id, box} of obstacles) {
        if (id === boat.id) continue;
        assert.ok(x1 < box.x0 || box.x1 < x0 || z1 < box.z0 || box.z1 < z0, boat.id + " blocked by " + id);
      }
      const bottom = floor.footprint((x0+x1)/2, (z0+z1)/2, x1-x0, z1-z0, 0);
      assert.ok(bottom && boat.position[1] - bottom.high > .35, boat.id + " departure depth");
      for (const x of [x0,x1]) for (const z of [z0,z1]) assert.equal(waterSurfaceAt(waters,x,z),seaLevel);
    }
    for (const group of groups.filter(g => g.parentId === "waterfront-slips")) {
      const row = group.objectIds.map(id => objectNamed(objects,id));
      const walk = objectNamed(row, group.id + "-walk"), deck = bounds(walk);
      const fingers = row.filter(o => o.id.startsWith("waterfront-finger-"));
      for (const boat of row.filter(o => o.piece.startsWith("stage-marina-"))) {
        const [x,,z] = boat.position, [beam,,length] = boat.size;
        const side = Math.sign(z - walk.position[2]), hull = bounds(boat);
        assert.equal(boat.yaw, side > 0 ? 180 : 0);
        const bowGap = side > 0 ? hull.z0 - deck.z1 : deck.z0 - hull.z1;
        assert.ok(bowGap > .25 && bowGap < 1, boat.id + " bow to main walk");
        const finger = fingers.find(f => {
          const gap = Math.abs(x-f.position[0]) - (beam+f.size[0])/2;
          return Math.sign(f.position[2]-walk.position[2]) === side && gap > .1 && gap < .6;
        });
        assert.ok(finger && finger.size[2] >= .85 * length, boat.id + " boarding finger");
        const laneZ = walk.position[2] + side * 26;
        clear(boat, hull.x0, hull.x1, Math.min(hull.z0,laneZ-length/2), Math.max(hull.z1,laneZ+length/2));
        // A circle covering the bow and both stern corners can turn within this
        // square. After the turn, trace the channel past every occupied slip.
        const radius = Math.hypot(beam,length)/2;
        clear(boat, x-radius, x+radius, laneZ-radius, laneZ+radius);
        clear(boat, x-length/2, 122+length/2, laneZ-beam/2, laneZ+beam/2);
        clear(boat, 122-radius, 122+radius, Math.min(laneZ,0)-radius, Math.max(laneZ,0)+radius);
        clear(boat, 122-radius, 168+radius, -radius, radius);
      }
    }
    const large = hulls.find(o => o.piece.endsWith("-superyacht"));
    if (large) {
      const box = bounds(large);
      assert.equal(large.yaw,0);
      assert.ok(quay.x0 - box.x1 > .3 && quay.x0 - box.x1 < 1);
      assert.ok(box.z0 > quay.z0 && box.z0 - quay.z0 < 4);
      clear(large, box.x0, box.x1, quay.z0 - 1 - large.size[2], box.z1);
    }
  }
});

test("visitor parking joins the marina road to the promenade and keeps the lawn furnishings clear", () => {
  for (const style of ["yacht-basin", "marina-cove"]) for (const seed of seeds) {
    const district = waterfrontDistrict(style, seed, true);
    const objects = district.objects;
    const group = objectNamed(district.groups, "waterfront-parking");
    const pieces = group.objectIds.map(id => objectNamed(objects, id));
    const apron = pieces.find(piece => piece.piece === "garage-apron");
    const drive = pieces.find(piece => piece.id.endsWith("-drive"));
    const path = objectNamed(pieces, "waterfront-parking-walk");
    assert.ok(apron && drive && pieces.some(item => item.piece === "parking-bay"));
    assert.ok(pieces.every(item => !item.locked));

    const [cx, base, cz] = apron.position;
    const roadEdge = bounds(objectNamed(objects, "waterfront-road-0")).x1;
    const driveSurface = landSurvey([drive]), apronTop = base + apron.size[1];
    const apronEdge = cx - apron.size[0] / 2;
    assert.ok(Math.abs(driveSurface(roadEdge, cz)) < .15);
    assert.ok(Math.abs(driveSurface(apronEdge, cz) - apronTop) < .02);

    const walk = landSurvey([path]), park = landSurvey([objectNamed(objects, "waterfront-park")]);
    const promenade = landSurvey([objectNamed(objects, "waterfront-promenade")]);
    const frontage = cx + apron.size[0] / 2;
    assert.ok(Math.abs(walk(frontage, cz) - apronTop) < 1e-5);
    for (let i = path.terrain.columns - 1; i < path.terrain.points.length; i += path.terrain.columns) {
      const [x, y, z] = worldPoint(path, path.terrain.points[i]);
      // Each mesh rounds its normalized vertices independently. Probe just inside
      // the promenade at their common edge.
      assert.ok(x > frontage && Math.abs(promenade(x + .0001, z) - y) < 1e-4, "walk ends at promenade");
    }
    const paving = landSurvey([path, drive]), inLot = footprintObstacle(apron);
    for (const id of objectNamed(district.groups, "waterfront-furnishings").objectIds) {
      const item = objectNamed(objects, id), [x,,z] = item.position;
      const [width,,depth] = item.size;
      assert.equal(paving.footprint(x, z, width, depth, item.yaw), undefined, id);
      assert.equal(inLot([x,z], [x,z], Math.hypot(width, depth) / 2), false, id);
    }
    for (const [x, y, z] of path.terrain.points.map(p => worldPoint(path, p))) {
      assert.ok(Math.abs(park(x, z) - y) < .4, "walk follows the park");
    }
    checkLiveDistrict(district);
    assert.deepEqual(parseLayoutText(layoutJSON(district)), district);
  }
  assert.deepEqual(waterfrontDistrict("dune-beach", 23, true), waterfrontDistrict("dune-beach", 23));
});

test("replaying a waterfront recipe preserves the choice of visitor parking, including older seed-only plans", () => {
  const recipe = {kind:"waterfront", style:"yacht-basin", seed:17};
  const plan = {version:1, recipe, side:"East", anchor:null, connect:true};
  function replay(options) {
    const saved = JSON.stringify({...plan, recipe:{...recipe, ...options}});
    return generateChunk(readChunkPlan(saved).recipe);
  }
  const withParking = waterfrontDistrict("yacht-basin", 17, true);
  assert.deepEqual(replay({includeParking:true}), withParking);
  const legacy = replay({});
  assert.deepEqual(replay({includeParking:false}), legacy);
  assert.ok(legacy.objects.every(item => item.piece !== "parking-bay"));
  assert.ok(withParking.objects.some(item => item.piece === "parking-bay"));
});

test("shore paths join the road, promenade and slips at walkable heights; the cove ramp reaches water", () => {
  for (const style of styles) for (const seed of seeds) {
    const { objects } = waterfrontDistrict(style, seed);
    const get = id => objectNamed(objects, "waterfront-" + id);
    const path = get("access-path"), promenade = get("promenade"), road = get("road-0");
    const ground = landSurvey([get("park"), get("beach"), get("bed")]);
    const cross = landSurvey([path]), walk = landSurvey([promenade]), roadDeck = partTransform(road, road.parts[0]);
    const z = path.position[2], {x0, x1} = bounds(path);
    assert.ok(inPart(x0, z, roadDeck));
    assert.ok(Math.abs(cross(x0, z) - (roadDeck.position[1] + roadDeck.size[1] / 2)) < .18);
    let intersection = false;
    for (let x = x0; x <= x1; x += .4) {
      const height = cross(x, z);
      assert.ok(Math.abs(height - ground(x, z)) < .18, style + " raised or missing path");
      if (Math.abs(height - walk(x, z)) < .14) intersection = true;
    }
    assert.ok(intersection, style + " path misses promenade");
    if (style === "dune-beach") {
      assert.ok(Number.isFinite(landSurvey([get("beach")])(x1, z)) && cross(x1, z) > seaLevel);
      continue;
    }
    const gangway = get("gangway"), bridge = landSurvey([gangway]), pontoon = get("pontoon");
    const deck = partTransform(pontoon, pontoon.parts[0]), top = deck.position[1] + deck.size[1] / 2;
    const end = bounds(gangway).x1;
    assert.ok(Math.abs(bridge(x1, z) - cross(x1, z)) < .15 && inPart(end, z, deck));
    for (let x = x1 + .5; x < end; x += .5) {
      assert.ok(Math.abs(bridge(x, z) - bridge(x - .5, z)) < .15);
    }
    assert.ok(Math.abs(bridge(end, z) - top) < .02);
    const walks = objects.filter(o => /^waterfront-dock-[a-z]-walk$/.test(o.id));
    for (const walk of walks) {
      const walkDeck = partTransform(walk, walk.parts[0]), joint = bounds(walk).x0;
      assert.ok(inPart(joint, walk.position[2], deck) && inPart(joint, walk.position[2], walkDeck));
      assert.ok(Math.abs(top - walkDeck.position[1] - walkDeck.size[1]/2) < .02);
      const letter = walk.id.split("-")[2].toUpperCase();
      for (const finger of objects.filter(o => o.id.startsWith("waterfront-finger-" + letter + "-"))) {
        const extent = bounds(finger), x = finger.position[0];
        const joinZ = finger.position[2] > walk.position[2] ? extent.z0 : extent.z1;
        const fingerDeck = partTransform(finger, finger.parts[0]);
        assert.ok(inPart(x, joinZ, walkDeck) && inPart(x, joinZ, fingerDeck));
        assert.ok(Math.abs(top - fingerDeck.position[1] - fingerDeck.size[1]/2) < .02);
      }
    }
    if (style === "marina-cove") {
      const ramp = get("launch"), rampZ = ramp.position[2], ends = bounds(ramp), height = landSurvey([ramp]);
      assert.ok(inPart(ends.x0, rampZ, roadDeck) && height(ends.x0, rampZ) > seaLevel);
      assert.ok(height(ends.x1, rampZ) < waterSurfaceAt(objects, ends.x1, rampZ) - .5);
    }
  }
});

test("each marina launch clears the largest recreational hull above the bed and through the end of the channel", () => {
  const largest = objectNamed(waterfrontDistrict("yacht-basin", 23).objects, "marina-moored-waterfront-stepped-glass-superyacht");
  const [beam,, length] = largest.size, draft = seaLevel - largest.position[1];
  for (const style of styles) for (const seed of seeds) {
    const { objects } = waterfrontDistrict(style, seed);
    const berths = objects.filter(o => o.piece === "naval-berth");
    assert.equal(berths.length, style === "dune-beach" ? 0 : 2);
    if (!berths.length) continue;
    const [red, blue] = ["red", "blue"].map(team => objectNamed(objects, "naval-berth-" + team));
    assert.ok(Math.hypot(red.position[0] - blue.position[0], red.position[2] - blue.position[2]) > length);
    const ground = landSurvey(objects);
    for (const berth of berths) {
      assert.ok(!berth.solid && berth.position[1] === seaLevel);
      const [bx,, bz] = berth.position;
      const bed = ground.footprint(bx, bz, beam, length, berth.yaw);
      assert.ok(bed && seaLevel - bed.high > draft + .5);
      const hull = {...berth, size:[beam, 1, length]};
      for (const [x, z] of footprint(hull)) {
        assert.equal(waterSurfaceAt(objects, x, z), seaLevel);
        assert.ok(seaLevel - ground(x, z) > draft + .5);
      }
    }
  }
});

test("open waves round-trip with their own moved seafloor; older unbacked tiles still receive seabeds", () => {
  const base = waterfrontDistrict("yacht-basin", 23);
  const addition = waterfrontDistrict("dune-beach", 71);
  const { doc: extended, id } = placeLandscape(base, addition, "East");
  assert.deepEqual(parseLayoutText(layoutJSON(extended)), extended);
  const sea = objectNamed(extended.objects, id + "-waterfront-water-1");
  assert.equal(sea.piece, "coastal-water-visual");
  // Simulate a user moving the appended bed east, leaving an actual gap through the shallows.
  const moved = structuredClone(extended);
  objectNamed(moved.objects, id + "-waterfront-bed").position[0] += 8;
  const repaired = parseLayoutText(layoutJSON(moved));
  assert.ok(objectNamed(repaired.objects, "bed-" + sea.id).solid);
  assert.ok(!repaired.objects.some(o => o.id === "bed-waterfront-seaward"));
  for (const movedIds of [["waterfront-beach"], ["waterfront-beach", "waterfront-bed"]]) {
    const lifted = structuredClone(base);
    for (const id of movedIds) objectNamed(lifted.objects, id).position[1] += 18;
    const fixed = parseLayoutText(layoutJSON(lifted));
    assert.ok(objectNamed(fixed.objects, "bed-waterfront-seaward").solid);
  }
  const mixed = structuredClone(base);
  const oldWater = { ...structuredClone(objectNamed(base.objects, "waterfront-seaward")), id:"legacy-open-sea", position:[400,-2.04,0] };
  const oldBank = { ...structuredClone(oldWater), id:"old-bank", piece:"coastal-land", solid:true, position:[355,-5,0], size:[10,6,12] };
  mixed.objects.push(oldWater, oldBank);
  const saved = parseLayoutText(layoutJSON(mixed));
  const floor = oldWater.position[1] - DOCK_DEPTH;
  const backup = objectNamed(saved.objects, "bed-legacy-open-sea");
  assert.equal(backup.position[1] + backup.size[1], floor);
  const bank = objectNamed(saved.objects, "old-bank");
  assert.equal(bank.position[1], floor);
  assert.equal(bank.position[1] + bank.size[1], 1);
  assert.ok(!saved.objects.some(o => o.id === "bed-waterfront-seaward"));
  assert.deepEqual(parseLayoutText(layoutJSON(saved)), saved);
});

test("appended marinas adopt only vacant team berths and retain their collection boat levels of detail", () => {
  const basin = waterfrontDistrict("yacht-basin", 23), cove = waterfrontDistrict("marina-cove", 71);
  const blank = {...emptyLayout(basin.map_id), ground:false};
  for (const occupiedTeam of [null, "red", "blue"]) {
    const existing = occupiedTeam ? {...objectNamed(basin.objects, "naval-berth-" + occupiedTeam), position:[-333, -7, 82]} : null;
    const starting = {...blank, objects:existing ? [existing] : []};
    const first = placeLandscape(starting, basin, "East");
    for (const team of ["red", "blue"]) {
      const id = "naval-berth-" + team, marker = objectNamed(first.doc.objects, id);
      if (team === occupiedTeam) {
        assert.deepEqual(marker, existing);
        assert.ok(objectNamed(first.doc.objects, first.id + "-" + id));
      } else {
        const source = objectNamed(basin.objects, id);
        assert.deepEqual(marker.position, source.position.map((n, i) => n + first.shift[i]));
      }
    }
    const next = placeLandscape(first.doc, cove, "West");
    for (const team of ["red", "blue"]) {
      const id = "naval-berth-" + team;
      assert.deepEqual(objectNamed(next.doc.objects, id), objectNamed(first.doc.objects, id));
      assert.ok(objectNamed(next.doc.objects, next.id + "-" + id));
    }
    const installed = next.doc.objects.filter(o => o.piece.startsWith("stage-marina-"));
    assert.equal(installed.length, 101);
    assert.ok(installed.every(o => o.id.startsWith("land-") && isMooredMarinaBoat(o)));
  }
});

test("placing dunes on a legacy ground plane lifts the bed, beach, water and access together", () => {
  const dunes = waterfrontDistrict("dune-beach", 71);
  const { doc, id, shift } = placeLandscape(emptyLayout(dunes.map_id), dunes, "South");
  const bed = objectNamed(doc.objects, id + "-waterfront-bed");
  assert.ok(shift[1] > 0 && bed.position[1] >= .19);
  for (const original of dunes.objects) {
    assert.deepEqual(objectNamed(doc.objects, id + "-" + original.id).position,
      original.position.map((value, i) => value + shift[i]));
  }
  const ground = landSurvey([bed]), x = 96 + shift[0], z = shift[2];
  assert.ok(waterSurfaceAt(doc.objects, x, z) - ground(x, z) > 4);
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
});

test("adding a cove to the installed Harbor Loop preserves the ocean, exposes dry park and gives each slip one calm water surface", () => {
  const harbor = harborMap.authored_layout, cove = waterfrontDistrict("marina-cove", 71);
  for (const side of ["North", "East", "South", "West"]) {
    const { doc, id, shift } = placeLandscape(harbor, cove, side, harborMap);
    const local = (x, z) => [shift[0] + x, shift[2] + z];
    const waters = doc.objects.filter(isWaterRegion);
    const ground = landSurvey(doc.objects);
    const layersAt = (x, z) => waters.filter(o => waterSurfaceAt([o], ...local(x, z)) !== null);
    // Off-centre probes avoid assigning a shared edge to either adjacent water tile.
    const ocean = waterSurfaceAt(harbor.objects, ...local(194, 7.1));
    assert.ok(Number.isFinite(ocean), side + " outside ocean");
    for (const [x, z, kind] of [[45,-57.2,"excavated-water"], [168,5.8,"coastal-water-visual"], [194,7.1,"coastal-water-visual"]]) {
      const layers = layersAt(x, z);
      assert.deepEqual(layers.map(o => o.piece), [kind], side + " double or incorrect surface at " + [x, z]);
      assert.ok(Math.abs(waterSurfaceAt(layers, ...local(x, z)) - ocean) < 1e-5, side + " water datum");
    }
    assert.ok(ground(...local(-74, 22.5)) > ocean && !layersAt(-74,22.5).length, side + " water across dry park");
    for (const team of ["red", "blue"]) {
      const marker = objectNamed(doc.objects, id + "-naval-berth-" + team), [x, y, z] = marker.position;
      assert.ok(Math.abs(y - ocean) < 1e-5 && Math.abs(waterSurfaceAt(waters, x, z) - ocean) < 1e-5);
      assert.ok(y - ground(x, z) > 3, side + " berth depth");
      assert.deepEqual(objectNamed(doc.objects, "naval-berth-" + team), objectNamed(harbor.objects, "naval-berth-" + team));
    }
    for (const [x, z] of [[194, 7.1], [88.7, 128.2], [-98.4, 51.3], [101.1, -130.7]]) {
      assert.ok(Math.abs(waterSurfaceAt(waters, ...local(x, z)) - waterSurfaceAt(harbor.objects, ...local(x, z))) < 1e-5,
        side + " outer water changed at " + [x, z]);
    }
    assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc, side + " save and reopen");
  }
});
