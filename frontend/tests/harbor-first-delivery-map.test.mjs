import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildDrivingMap, distance, interpolate } from "../src/navigation/lanes/drivingLanes.ts";
import { laneObstacles } from "../src/navigation/lanes/laneObstacles.ts";
import { locateLane, lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { bindCircuit, quayCircuit } from "../src/navigation/lanes/quayCircuit.ts";
import { parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { gateApproachBoxes } from "../src/game/preview/harborGateApproach.ts";

const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const installed = read("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json");
const layout = installed.authored_layout;
const objects = layout.objects;
const map = buildDrivingMap(objects);
const anchors = ["quest-inez", "quest-inez-shipment"].map(id => objects.find(o => o.id === id));
const asPoint = ([x, y, z]) => ({ x, y, z });

// The pilot's job uses ordinary box pavement, not bridge meshes. Check the
// installed geometry's support footprint, including rotated source boxes.
function supported(p) {
  return objects.some(o => o.solid && o.parts.some(part => {
    if (part.solid === false || part.shape !== "box" || part.rise) return false;
    const angle = o.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const dx = p.x - o.position[0], dz = p.z - o.position[2];
    const x = c * dx - s * dz - part.position[0] * o.size[0];
    const z = s * dx + c * dz - part.position[2] * o.size[2];
    const top = o.position[1] + (part.position[1] + part.size[1] / 2) * o.size[1];
    return Math.abs(x) <= part.size[0] * o.size[0] / 2 &&
      Math.abs(z) <= part.size[2] * o.size[2] / 2 && Math.abs(top - p.y) < .12;
  }));
}

function walkingPath(start, destination) {
  const step = .4, blocked = laneObstacles(objects, new Set(), .35, 1.8);
  const local = p => [Math.round((p.x - destination.x) / step), Math.round((p.z - destination.z) / step)];
  const origin = local(start), queue = [origin], visited = new Set([origin.join(",")]);
  const point = ([x, z]) => ({ x: destination.x + x * step, y: destination.y, z: destination.z + z * step });
  const minX = Math.min(origin[0], 0) - 10, maxX = Math.max(origin[0], 0) + 10;
  const minZ = Math.min(origin[1], 0) - 10, maxZ = Math.max(origin[1], 0) + 10;
  for (let i = 0; i < queue.length; i++) {
    const [x, z] = queue[i];
    if (x === 0 && z === 0) return true;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = [x + dx, z + dz], key = next.join(",");
      if (next[0] < minX || next[0] > maxX || next[1] < minZ || next[1] > maxZ || visited.has(key)) continue;
      const a = point([x, z]), b = point(next);
      if (!supported(b) || blocked(a, b, "walking")) continue;
      visited.add(key);
      queue.push(next);
    }
  }
  return false;
}

test("installed delivery anchors are editable source placements with walking support", () => {
  parseLayout(layout, "harbor_gate");
  assert(anchors.every(Boolean), "both public interaction anchors must be installed");
  const blocked = laneObstacles(objects, new Set(), .35, 1.8);
  for (const anchor of anchors) {
    assert.equal(anchor.locked, false);
    assert.equal(anchor.solid, false, "paint must not become a permanent NPC or shipment collider");
    assert.equal(anchor.size[1], .02, "only ground paint is baked at the runtime actor anchor");
    const point = asPoint(anchor.position);
    assert(supported(point), anchor.id + " needs supported feet");
    assert(!blocked(point, point, "walking"), anchor.id + " needs standing clearance");
    const approach = locateLane(map, point);
    assert(approach && approach.distance < 6, anchor.id + " needs nearby public parking");
    assert(walkingPath(approach.point, point), anchor.id + " needs a walk around the counter/stock");
  }
});

test("the installed delivery has supported, unobstructed road paths in both directions", () => {
  const stops = anchors.map(o => locateLane(map, asPoint(o.position)));
  const blocked = laneObstacles(objects, new Set(), .87, 1.5);
  for (const [start, end] of [[stops[0], stops[1]], [stops[1], stops[0]]]) {
    const path = lanePath(map, start, end);
    assert(path, "a consumed shipment must not strand the returning driver on a dead-end lane");
    assert(path.every(i => map.lanes[i].road === "harbor-7" || map.lanes[i].road.startsWith("gate-inez-")),
      "this first job must remain reachable on the west bank without any bridge or road closure");
    const points = routePoints(map, path, start.point, end.point);
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1], b = points[j], length = distance(a, b);
      assert(!blocked(a, b, "delivery"), "the authored return loop must fit the car's width and height");
      const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
      for (let i = 0; i <= Math.ceil(length / .5); i++) {
        const p = interpolate(a, b, i / Math.ceil(length / .5));
        for (const side of [-.78, .78]) {
          assert(supported({ x: p.x + side * dz, y: p.y, z: p.z - side * dx }),
            "both tire tracks need real pavement or ground support");
        }
      }
    }
  }
});

test("the job preserves the original district, race circuit and clear garage arrivals", () => {
  const source = read("../../avenlab-server/src/assets/blocks/harbor_canal_blue_colliders.json").authored_layout;
  const byId = new Map(objects.map(o => [o.id, o]));
  for (const original of source.objects) {
    assert.deepEqual(byId.get(original.id), original.id === "harbor-219"
      ? { ...original, name: "Inez's Parts Workshop" } : original,
    "existing district placement changed: " + original.id);
  }
  assert(bindCircuit(map, objects, quayCircuit), "the full Quayside Circuit stays open");
  const blocked = laneObstacles(objects, new Set(), .87, 1.5);
  const gate = objects.find(o => o.id === "gate-signal-beam");
  assert.equal(layout.spawns.length, 20);
  for (const spawn of layout.spawns) {
    const start = asPoint(spawn.position), end = { ...start, z: gate.position[2] };
    assert(!blocked(start, end, "departure"), "new job scenery cannot obstruct the garage arrival lane");
  }
  assert.deepEqual(read("../src/game/preview/harborGatePreview.json"), gateApproachBoxes(layout),
    "the private garage approach must use this installed district's actual geometry");
});
