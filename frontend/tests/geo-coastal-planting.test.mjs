import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { coastalPlantGeometry } from "../src/world/coastalPlantGeometry.ts";
import { fittedLayout } from "../src/world/fittedLayout.ts";
import { coastalPlanting, plantingRadius } from "../src/worldBuilder/generation/coastalPlanting.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { waterAt } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";
import { isWaterRegion, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";

const world = JSON.parse(readFileSync(new URL(
  "../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url))).authored_layout;
const { objects } = fittedLayout(world);
const plants = coastalPlanting(objects);

test("five distinct plants grow in dry soil around the installed harbor, city and hillside drives", () => {
  assert.deepEqual(coastalPlanting(objects), plants);
  const roads = Object.groupBy(plants, p => p.road);
  assert.ok(plants.length >= 4500 && plants.length <= 5200);
  assert.ok(Object.keys(roads).length >= 11);
  for (const id of ["sd-strand","sd-harbor","sd-summit"]) assert.ok(roads[id].length >= 300, id);
  assert.ok(roads["sd-city-embarcadero"].length >= 80);
  assert.equal(new Set(plants.map(p => p.species)).size, 5);
  const surface = landSurvey(objects), { paths } = miniSanDiegoRoads(), waters = objects.filter(isWaterRegion);
  for (const p of plants) {
    if (p.road.startsWith("sd-valley-bed-") || p.road==="sd-valley-roundabout") continue; // Raised islands have dedicated footprint checks.
    const road = nearestSanDiegoRoad(paths, p.x, p.z);
    assert.ok(road.distance - road.width/2 >= plantingRadius(p.species,p.size) + .30, road.path.id);
    assert.equal(surface(p.x,p.z), p.y);
    assert.equal(waterAt(p.x,p.z), false);
    assert.ok(p.y > (waterSurfaceAt(waters,p.x,p.z) ?? -Infinity) + .27);
  }
});

test("a new angled gangway clears the whole planted verge under its deck", () => {
  const site = plants.find(p => p.road === "sd-strand");
  const deck = colliderBox("test-gangway","floating-gangway",[site.x,site.y+.6,site.z],[14,.4,5],"#ad9379",35,false);
  const replanted = coastalPlanting([...objects,deck]), angle = 35*Math.PI/180;
  assert.ok(replanted.length > 0 && replanted.length <= 5200);
  assert.ok(!replanted.some(p => p.x === site.x && p.z === site.z));
  for (const p of replanted) {
    const dx=p.x-site.x, dz=p.z-site.z, radius=plantingRadius(p.species,p.size);
    const u=dx*Math.cos(angle)-dz*Math.sin(angle), v=dx*Math.sin(angle)+dz*Math.cos(angle);
    assert.ok(Math.abs(u) >= 7+radius+.35 || Math.abs(v) >= 2.5+radius+.35);
  }
});

test("each native flowering form fits its clearance radius and has bounded, colored geometry", () => {
  for (const species of ["agave","sage","buckwheat","poppy","rush"]) {
    const geometry=coastalPlantGeometry(species), positions=geometry.getAttribute("position");
    assert.ok(geometry.index.count/3 <= 750);
    assert.equal(geometry.getAttribute("color").count,positions.count);
    for(let i=0;i<positions.count;i++){
      assert.ok(Math.hypot(positions.getX(i),positions.getZ(i)) <= plantingRadius(species,1)+.001);
      assert.ok(positions.getY(i) >= -.05 && positions.getY(i) <= 1);
    }
    geometry.dispose();
  }
});

test("feather palms retain an upright crown and pendant outer fronds in both wind-ready levels", async () => {
  const { coastalPalm } = await import("../src/worldBuilder/scene/coastalPalm.ts");
  for (const coarse of [true,false]) {
    const geometry=coastalPalm(coarse), positions=geometry.getAttribute("position"), flex=geometry.getAttribute("leafFlex");
    const fronds=Array.from({length:positions.count},(_,i)=>i).filter(i=>flex.getX(i)>.05);
    assert.ok(fronds.some(i=>positions.getY(i)>.97));
    assert.ok(fronds.some(i=>positions.getY(i)<.68));
    assert.ok(fronds.every(i=>Math.abs(positions.getX(i))<=.5 && Math.abs(positions.getZ(i))<=.5));
    assert.ok(geometry.index.count/3 <= (coarse ? 380 : 2400));
    geometry.dispose();
  }
});
