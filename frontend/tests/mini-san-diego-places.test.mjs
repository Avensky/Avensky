import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isTorreyPine } from "../src/worldBuilder/props/torreyPines.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";

const { authored_layout: world } = JSON.parse(readFileSync(
  new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url)));
const lookup = new Map(world.objects.map(o => [o.id, o]));
const network = miniSanDiegoRoads();
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < .001, actual + " differs from " + expected);

test("a car can descend the open eight-metre Market ramp onto B1 and clear the overhead deck", () => {
  const [x,y,z] = network.junctions.garage;
  const terrain = landSurvey(world.objects.filter(o => o.id.startsWith("sd-land-")));
  let endX=x, endY=y;
  for (let i=1; i<=5; i++) {
    const segment = lookup.get("sd-market-garage-ramp-" + i);
    const [w,h,d] = segment.size, solid = segment.parts[0];
    const mid = segment.position[1] + (solid.position[1] + solid.size[1]/2)*h;
    const rise = (solid.rise ?? 0)*h;
    near(d,8); near(segment.position[2],z);
    near(segment.position[0]-w/2,endX); near(mid-rise/2,endY);
    assert.ok(Math.abs(rise/w) < .18);
    for(const lateral of [-3,0,3])
      assert.equal(terrain(segment.position[0],z+lateral),undefined);
    endX=segment.position[0]+w/2; endY=mid+rise/2;
  }
  const floor = lookup.get("sd-market-garage-b1-apron"), roof = lookup.get("sd-market-garage-roof");
  near(endY,y-4.6); near(endY,floor.position[1]+floor.size[1]);
  near(endX,floor.position[0]-floor.size[0]/2);
  assert.ok(roof.position[1] - endY >= 4);
  assert.equal(world.objects.filter(o => o.id.startsWith("sd-market-garage-b1-bay-")).length,18);
});

test("both shopping halls open onto marked parking on their own public road", () => {
  for (const id of ["sd-city-ballpark","sd-city-cedar"]) {
    const shop=lookup.get(id+"-shopping"), parking=lookup.get(id+"-parking-apron");
    assert.equal(shop.destruction.enabled,true);
    near(shop.yaw,parking.yaw);
    const a=shop.yaw*Math.PI/180,dx=parking.position[0]-shop.position[0],dz=parking.position[2]-shop.position[2];
    near(dx*Math.cos(a)-dz*Math.sin(a),0);
    near(dx*Math.sin(a)+dz*Math.cos(a),(shop.size[2]+parking.size[2])/2+1.5);
    const nearest=nearestSanDiegoRoad(network.paths,parking.position[0],parking.position[2]);
    assert.equal(nearest.path.id,id);
    near(nearest.distance-nearest.width/2-parking.size[2]/2,.38);
    assert.ok(world.objects.filter(o => o.id.startsWith(id+"-parking-bay-")).length >= 8);
  }
});

test("the installed waterfront combines a docked ship, complete airport, street palms and diverse tree species", () => {
  assert.equal(lookup.get("sd-museum-carrier").piece,"big-e-docked");
  assert.equal(lookup.get("sd-air-runway").piece,"runway");
  assert.ok(lookup.get("sd-air-runway").size[2]>350);
  assert.ok(lookup.get("sd-landmark-tower").size[1]>100);
  assert.ok(world.objects.filter(o=>o.piece==="coastal-feather-palm").length>=100);
  assert.ok(new Set(world.objects.filter(o=>o.id.startsWith("scene-sd-tree-") && o.piece.startsWith("stage-tree")).map(o=>o.piece)).size>=7);
  const lots=world.objects.filter(o=>o.id.endsWith("-parking-apron"));
  assert.ok(lots.length>=7);
});

test("every planted avenue tree touches the finished road bank, land or sidewalk", () => {
  const land = landSurvey(world.objects);
  const sidewalks = world.objects.filter(o => o.piece === "sidewalk");
  const water = world.objects.filter(o => o.piece === "coastal-water-visual");
  const trees = world.objects.filter(o => o.id.startsWith("scene-sd-tree-"));
  assert.ok(trees.length >= 435);
  for (const tree of trees) {
    const [x, y, z] = tree.position;
    const root = land(x, z, authoredSurfaceHeight(sidewalks, x, z));
    near(y, root - .03);
    assert.ok(root > (authoredSurfaceHeight(water, x, z) ?? -Infinity), tree.id);
  }
});

test("building pads meet the uphill edge and extend through the full downhill footprint", () => {
  const land = landSurvey(world.objects);
  const buildings = world.objects.filter(o => /^sd-parcel-\d+$/.test(o.id));
  assert.ok(buildings.length >= 135);
  for (const building of buildings) {
    const [x, y, z] = building.position, [w, , d] = building.size;
    const {high, low} = land.footprint(x, z, w, d, building.yaw);
    assert.ok(high - low <= 5.4);
    near(y, high - .03);
    const foundation = lookup.get(building.id + "-foundation");
    if (y <= low) continue;
    near(foundation.position[1] + foundation.size[1], y);
    assert.ok(foundation.position[1] < low);
    assert.deepEqual([foundation.size[0], foundation.size[2], foundation.yaw], [w, d, building.yaw]);
  }
});

test("a rotated parcel captures a ridge inside its perimeter", () => {
  const ridge = terrainPatch("ridge", "Interior crest", [
    [[-8, 0, -8], [0, 0, -8], [8, 0, -8]],
    [[-8, 0, 0], [0, 5, 0], [8, 0, 0]],
    [[-8, 0, 8], [0, 0, 8], [8, 0, 8]],
  ], "#776644");
  const terrain = landSurvey([ridge]);
  const range = terrain.footprint(0, 0, 4, 3, 37);
  near(range.high, 5);
  assert.ok(range.low > 2 && range.low < 4.5);
  assert.equal(terrain.footprint(30, 30, 4, 3, 37), undefined);
});

test("La Jolla homes meet the graded lots around separate bends and leave open road and planting space", () => {
  const terrain = landSurvey(world.objects);
  const homes = world.objects.filter(o => o.piece === "hillside-villa");
  assert.equal(new Set(homes.map(o => o.name)).size, 3);
  for (const home of homes) {
    const [x,y,z] = home.position;
    const levels = terrain.footprint(x,z,home.size[0],home.size[2],home.yaw);
    const footing = lookup.get(home.id + "-foundation");
    near(y, levels.high - .025);
    near(footing.position[1] + footing.size[1], y);
    assert.ok(footing.position[1] <= levels.low);
    assert.equal(nearestSanDiegoRoad(network.paths,x,z).path.id, "sd-summit");
    assert.ok(homes.every(other => other === home || Math.hypot(x-other.position[0],z-other.position[2]) >= 115));
  }
  const trees = world.objects.filter(o => o.id.startsWith("scene-sd-tree-"));
  const hillsideTrees = new Set();
  for (const tree of trees) {
    const r = nearestSanDiegoRoad(network.paths,tree.position[0],tree.position[2]);
    const highPalm = tree.piece === "coastal-feather-palm" && tree.size[1]*.60 > 4.5;
    // High Torrey limbs are checked against the complete drivable height in geo-torrey-pines.
    const trunk = tree.parts[0], torreyTrunk = isTorreyPine(tree.piece);
    const clearance = torreyTrunk ? Math.hypot(trunk.size[0]*tree.size[0],trunk.size[2]*tree.size[2])/2 :
      highPalm ? .55 : Math.max(tree.size[0],tree.size[2])/2;
    assert.ok(r.distance >= r.width/2 + clearance + .449, tree.id);
    if (r.path.id === "sd-summit") hillsideTrees.add(tree.piece);
  }
  for (const species of ["stage-tree-oak-1", "stage-tree-sycamore", "stage-tree-birch-1"]) assert.ok(hillsideTrees.has(species));
});

test("downtown tables have a pair of seats and leave room beside the carriageway", () => {
  const props = world.objects.filter(o => o.id.includes("-front-"));
  const tables = props.filter(o => o.piece === "harbor-table");
  assert.ok(tables.length >= 2 && props.some(o => o.piece === "harbor-news"));
  for (const table of tables) {
    const chairs = props.filter(o => o.piece === "harbor-chair" && o.id.startsWith(table.id.replace(/0$/, "")));
    assert.equal(chairs.length,2);
    for (const chair of chairs) near(Math.hypot(chair.position[0]-table.position[0],chair.position[2]-table.position[2]),table.size[0]*325.6/340);
  }
  for (const item of props) {
    const r = nearestSanDiegoRoad(network.paths,item.position[0],item.position[2]);
    assert.ok(r.distance - r.width/2 - Math.hypot(item.size[0],item.size[2])/2 >= 1.35);
  }
});
