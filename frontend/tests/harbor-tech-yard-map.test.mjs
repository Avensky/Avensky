import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";
import { harborGateOrigin } from "../src/game/preview/harborGateApproach.ts";
import { laneObstacles } from "../src/navigation/lanes/laneObstacles.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { locateLane, lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { bindCircuit, quayCircuit } from "../src/navigation/lanes/quayCircuit.ts";

const map = JSON.parse(fs.readFileSync(new URL("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json", import.meta.url)));
const layout = map.authored_layout, objects = layout.objects;
const byId = new Map(objects.map(item => [item.id, item]));
const point = ([x, y, z]) => ({ x, y, z });
const walkingBlocked = laneObstacles(objects, new Set(), .35, 1.8);
function supported(p) {
  return objects.some(item => item.solid && item.parts.some(part => {
    if (part.solid === false || part.shape !== "box" || part.rise) return false;
    const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const dx = p.x - item.position[0], dz = p.z - item.position[2];
    const x = c * dx - s * dz - part.position[0] * item.size[0];
    const z = s * dx + c * dz - part.position[2] * item.size[2];
    const top = item.position[1] + (part.position[1] + part.size[1] / 2) * item.size[1];
    return Math.abs(x) <= part.size[0] * item.size[0] / 2 && Math.abs(z) <= part.size[2] * item.size[2] / 2 && Math.abs(top - p.y) < .04;
  }));
}
function walk(a, b) {
  assert(!walkingBlocked(a, b, "tech-yard-walk"), "the complete walking segment needs static clearance");
  const count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .25);
  for (let i = 0; i <= count; i++) {
    const t = count ? i / count : 0;
    assert(supported({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }),
      "the authored walk must remain on supported ground");
  }
}

test("Tech Yard installs three source-bound shared bays and one public Uri anchor", () => {
  parseLayout(layout, "harbor_gate");
  const [ox, oy, oz] = harborGateOrigin;
  for (const [i, door] of GARAGE_BAY_DOORS.entries()) {
    const bay = byId.get("tech-yard-bay-" + (i + 1));
    assert.deepEqual(bay.position, [ox + door.position[0], oy, oz + .8]);
    assert.equal(bay.locked, false);
    assert.equal(bay.solid, false, "occupancy is a live vehicle, not a permanent parked prop");
    assert.equal(door.width, 3.5);
    assert(supported(point(bay.position)));
    const arrival = byId.get("tech-yard-exit-" + (i + 1));
    assert(arrival.position[2] > oz + door.position[2] + 6, "arrival stays beyond the doorway after the menu drive-out");
    for (const team of ["red", "blue"]) {
      const spawn = layout.spawns.find(spawn => spawn.id === `spawn-${team}-${i}`);
      assert.deepEqual(spawn.position, arrival.position, "team arrivals derive the clear exterior source anchor");
      assert.equal(spawn.yaw, arrival.yaw);
    }
  }
  const uri = byId.get("quest-uri");
  assert.equal(objects.filter(item => item.id === "quest-uri").length, 1);
  assert.equal(uri.solid, false);
  assert(supported(point(uri.position)));
  assert(!walkingBlocked(point(uri.position), point(uri.position), "uri"));
  assert.equal(new Set(layout.spawns.map(spawn => spawn.position.join(","))).size, 10,
    "red/blue declarations do not double physical bay capacity");
});

test("each bay has a supported public walk to Uri and an open route toward Inez", () => {
  const customer = point(byId.get("tech-yard-uri-approach").position), uri = point(byId.get("quest-uri").position);
  const graph = buildDrivingMap(objects), inez = locateLane(graph, point(byId.get("quest-inez").position));
  const carBlocked = laneObstacles(objects, new Set(), 1.25, 2.1);
  for (const i of [1, 2, 3]) {
    const bay = point(byId.get("tech-yard-bay-" + i).position);
    const outside = { ...bay, z: -274.5 };
    walk(bay, outside);
    walk(outside, customer);
    walk(customer, uri);
    walk(uri, customer);
    walk(customer, outside);
    walk(outside, bay);
    const exitPoint = point(byId.get("tech-yard-exit-" + i).position), exit = locateLane(graph, exitPoint);
    assert(exit && exit.distance < 6, "the bay apron must meet a nearby public lane");
    assert(!carBlocked(exitPoint, exit.point, "yard-departure"), "a full Sierra-sized approach must clear the authored junction");
    walk(exitPoint, exit.point);
    assert(lanePath(graph, exit, inez), "starter bay can join Inez's public delivery route");
    assert(lanePath(graph, inez, exit), "Inez's completed run can return toward the yard");
  }
  assert(bindCircuit(graph, objects, quayCircuit), "the shared Quayside Circuit remains open");
});

test("company and tenant signs remain editable geometry within the authored map", () => {
  const signs = ["gate-tech-yard-brand", "gate-tech-yard-tenant-1", "gate-tech-yard-tenant-2", "gate-tech-yard-tenant-3"]
    .map(id => byId.get(id));
  assert.deepEqual(signs.map(item => item.name), ["AVENSKY TECH", "01 MECHANICS", "02 BODYSHOP", "03 STARTER BAY"]);
  for (const sign of signs) {
    assert.equal(sign.locked, false);
    assert.equal(sign.solid, false);
    assert(sign.parts.length > 50 && sign.parts.length <= 512, "the lettering is included in the actual editor object");
    assert(sign.position[1] >= 3.3, "tenant boards stay above all vehicle clearance");
  }
});
