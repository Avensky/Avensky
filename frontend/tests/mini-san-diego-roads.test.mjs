import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";
import { scenicRoutes, scenicCourse } from "../previews/scenicDrive.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { bindCircuit, layoutCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { geo, waterAt } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";
import { miniSanDiegoRoads } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";

const { authored_layout: installed } = JSON.parse(readFileSync(
  new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url)));
const byId = new Map(installed.objects.map(object => [object.id, object]));
const network = miniSanDiegoRoads();

test("installed asphalt clears the actual collision triangles across each road and through each joint", () => {
  const groundAt = landSurvey(installed.objects.filter(o => !o.terrain?.traffic));
  for (const path of network.paths) {
    for (let i = 1; i < path.points.length; i++) {
      const id = path.id + "-road-" + (i - 1);
      const road = byId.get(id);
      const { a, b } = excavationRun(road);
      for (const axis of [0, 1, 2]) {
        assert.ok(Math.abs(a[axis] - path.points[i - 1][axis]) < .0001, id + " entry");
        assert.ok(Math.abs(b[axis] - path.points[i][axis]) < .0001, id + " exit");
      }
      const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
      assert.ok(Math.abs(b[1] - a[1]) <= .12 * length + .0001, id + " excessive grade");
      const steps = Math.ceil(length);
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, cx = a[0] + dx * t, cz = a[2] + dz * t;
        assert.ok(path.elevated || !waterAt(cx, cz), id + " crosses open water at grade");
        const asphalt = a[1] + t * (b[1] - a[1]);
        for (const offset of [-.5, -.25, 0, .25, .5]) {
          const x = cx + offset * path.width * dz / length;
          const z = cz - offset * path.width * dx / length;
          const terrain = groundAt(x, z);
          assert.ok(terrain !== undefined, id + " misses installed relief");
          assert.ok(asphalt > terrain + .04, id + " terrain protrudes at " + [x, z]);
        }
      }
    }
  }
});

test("the full installed city admits the coast–valley circuit, both bridge approaches and the garage", () => {
  const course = layoutCircuit(installed);
  const graph = buildDrivingMap(installed.objects);
  const circuit = bindCircuit(graph, installed.objects, course);
  assert.equal(circuit?.name, "Bay to Canyon Circuit");
  assert.ok(circuit.metres > 8000 && circuit.metres < 10000);
  const bridge = network.paths.find(p => p.id === "sd-coronado");
  assert.ok(Math.max(...bridge.points.map(p => p[1])) > 16);
  for (const id of ["sd-coronado", "sd-river", "sd-channel", "sd-city-garage", "sd-island", "sd-terminal"]) {
    const path = network.paths.find(p => p.id === id);
    for (let i = 1; i < path.points.length; i++) {
      const road = id + "-road-" + (i - 1);
      const lanes = graph.lanes.filter(lane => lane.road === road);
      assert.ok(lanes.length >= 2, road + " lacks a two-way approach");
    }
  }
  const { x, z } = geo(-117.1568, 32.715);
  assert.deepEqual(network.junctions.garage, [x, network.junctions.garage[1], z]);
  const inbound = graph.lanes.findIndex(lane => lane.road === "sd-market-garage-b1-apron" && lane.end.x > lane.start.x);
  const outbound = graph.lanes.findIndex(lane => lane.road === "sd-market-garage-b1-apron" && lane.end.x < lane.start.x);
  const waterfront = {lane:circuit.lanes[0], t:.5};
  assert.ok(inbound >= 0 && outbound >= 0);
  assert.ok(lanePath(graph, waterfront, {lane:inbound, t:.8}), "drive into the underground garage");
  assert.ok(lanePath(graph, {lane:outbound, t:.1}, waterfront), "return from B1 to the waterfront");
  const changed = buildDrivingMap(installed.objects, new Set(["sd-valley-road-7"]));
  assert.equal(bindCircuit(changed, installed.objects, course), null);
});

test("tires stay continuously on the graded La Jolla summit hairpin in both directions", async () => {
  await RAPIER.init();
  const world=makeWorld(installed);
  const route=scenicRoutes(installed.objects).get("sd-summit");
  try {
    for (const lateral of [-2.45,-.85,.85,2.45]) {
      const course=scenicCourse(route.pieces,undefined,lateral);
      let previous;
      for (let step=0;step<=320;step++) {
        const [x,y,z]=course.station(148+step*.05).eye;
        const ray=new RAPIER.Ray({x,y,z},{x:0,y:-1,z:0});
        const hit=world.castRay(ray,2,true);
        assert.ok(hit?.collider.parent().userData?.id.startsWith("sd-summit-road-"),"wheel lost pavement");
        const top=y-hit.toi;
        if (previous!==undefined) assert.ok(Math.abs(top-previous)<.012,"wheel struck a transverse lip");
        previous=top;
      }
    }
  } finally { world.free(); }
});
