import assert from "node:assert/strict";
import test from "node:test";
import { buildDrivingMap, distance, hasDrivingSurface, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import measured from "../src/navigation/lanes/highwayCenterlines.json" with { type: "json" };
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { addPiece, emptyLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { coastalDistrict } from "../src/worldBuilder/generation/coastalDistrict.ts";
import { harborCanal } from "../src/worldBuilder/generation/harborCanal.ts";
import { harborExchange } from "../src/worldBuilder/generation/harborExchange.ts";
import { roadSocket } from "../src/worldBuilder/generation/transport.ts";
import { kitAssets } from "../src/worldBuilder/mapKit/catalog.ts";
import { worldSocket } from "../src/worldBuilder/mapKit/sockets.ts";
import { transportAssets } from "../src/worldBuilder/models/modelCatalog.ts";
import { ROAD_ASSETS } from "../src/worldBuilder/roads/roadCatalog.ts";

const place = (id, at = [0, 0, 0], yaw = 0) => addPiece(emptyLayout("coastal_district"), id, at, yaw).objects[0];
const xyz = ([x, y, z]) => ({ x, y, z });
const near = (p, q) => assert.ok(distance(p, q) < .0001, JSON.stringify({ p, q }));
const off = item => {
  assert.equal(hasDrivingSurface(item), false, item.piece);
  assert.equal(buildDrivingMap([item]).lanes.length, 0, item.piece);
};
function checkDecks(item, decks) {
  const { piece } = item;
  const graph = buildDrivingMap([item]);
  assert.equal(hasDrivingSurface(item), true, piece);
  assert.equal(graph.lanes.length, 2 * decks.reduce((sum, d) => sum + d.steps, 0), piece);
  assert.ok(graph.lanes.every(l => l.mode === "road" && l.road === item.id), piece);
  // A complete traversal must reach only the far socket on this deck, even
  // on the four assets with an independently driveable road overhead.
  for (const { sockets, steps } of decks) for (const side of [0, 1]) {
    const start = graph.junctions.findIndex(p => distance(p, xyz(sockets[side])) < .0001);
    assert.notEqual(start, -1, piece);
    let lane = graph.lanes.find(l => l.from === start);
    assert.ok(lane, piece);
    for (let n = 1; n < steps; n++) {
      assert.equal(lane.next.length, 1, piece);
      lane = graph.lanes[lane.next[0]];
    }
    assert.deepEqual(lane.next, [], piece);
    near(graph.junctions[lane.to], xyz(sockets[1 - side]));
  }
  assert.equal(buildDrivingMap([item], new Set([item.id])).lanes.length, 0, piece);
  off({ ...item, solid: false });
}

test("all measured tunnel, highway and bridge paths reach their own collision sockets on both levels", () => {
  let pieces = 0, decks = 0;
  for (const asset of transportAssets) {
    const item = place("prefab-" + asset.id, [13, -4, 19], 73);
    if (!asset.paths?.length) {
      off(item);
      continue;
    }
    item.size = item.size.map((n, i) => n * [.71, 1.17, 1.32][i]);
    checkDecks(item, asset.paths.map((path, deck) => ({
      sockets: [false, true].map(end => roadSocket(item, end, deck).point), steps: path.points.length - 1,
    })));
    pieces++;
    decks += asset.paths.length;
    item.model.visible.floor = false;
    off(item);
    item.model.visible.floor = true;
    item.model.collision.floor = false;
    off(item);
  }
  assert.deepEqual([pieces, decks], [57, 61]);
});

test("map kit follows every socket and measured bend, omitting both supporting pedestals", () => {
  let count = 0;
  for (const asset of kitAssets) {
    const item = place("kit-" + asset.id, [24, 4, -11], -51);
    if (!asset.sockets.length) {
      off(item);
      continue;
    }
    item.size = item.size.map((n, i) => n * [.71, 1.17, 1.32][i]);
    if (/bend|rise/.test(asset.id)) assert.ok(measured[item.piece]?.length > 2, asset.id);
    checkDecks(item, [{
      sockets: asset.sockets.map(s => worldSocket(item, asset, s).position),
      steps: (measured[item.piece]?.length ?? 2) - 1,
    }]);
    count++;
  }
  assert.equal(count, 32);
  for (const asset of ROAD_ASSETS) {
    const item = place("glb-" + asset.id, [24, 4, -11], -51);
    assert.equal(buildDrivingMap([item]).lanes.length, { intersection: 8, road_narrow: 1, road_wide: 2 }[asset.id]);
    item.road.collision.surface = false;
    off(item);
  }
});

test("lane offsets stay within scaled ribbons and rotate rigidly with their parent", () => {
  for (const id of ["prefab-wb-bridgeset-bridge01", "prefab-wb-tunnelsystem-leftc", "kit-highway_46_narrow_bend90_level"]) {
    const item = place(id);
    item.size = item.size.map((n, i) => n * [.6, 1, 1.45][i]);
    const unrotated = buildDrivingMap([item]);
    const rotated = buildDrivingMap([{ ...item, yaw: 90 }]);
    assert.equal(unrotated.lanes.length, rotated.lanes.length);
    for (const [i, lane] of unrotated.lanes.entries()) {
      for (const key of ["start", "end"]) {
        const { x, y, z } = lane[key];
        near(rotated.lanes[i][key], { x: z, y, z: -x });
      }
    }
  }
});

test("the editable span, both landings and ramps use their solid parts and real top elevations", () => {
  const span = place("bridge-span", [50, 3, -8], 90);
  span.size = [10, 8, 36];
  const slab = span.parts[0], top = 3 + 8 * (slab.position[1] + slab.size[1] / 2);
  checkDecks(span, [{ sockets: [[32, top, -8], [68, top, -8]], steps: 1 }]);
  const ramp = place("ramp-roof", [80, top - 6, -8], 90);
  const landing = place("landing-deck", [22, top - .5, -8], 90);
  const road = place("road", [104, top - 6.2, -8], 90);
  const graph = buildDrivingMap([road, ramp, span, landing]);
  assert.equal(graph.lanes.length, 8);
  assert.equal(graph.lanes.filter(l => l.next.length === 1).length, 6);
  slab.solid = false;
  off(span);
  for (const id of ["ramp", "ramp-low", "ramp-roof", "launch-gallery"]) {
    const item = place(id, [0, 2, 0], 90);
    const [, rise, length] = item.size;
    checkDecks(item, [{ sockets: [[length / 2, 2, 0], [-length / 2, 2 + rise, 0]], steps: 1 }]);
  }
  for (const id of ["urban-tunnel-shell", "mountain-curved-tunnel", "highway-support-pier", "highway-guardrail"]) off(place(id));
  const shell = place("urban-tunnel-shell");
  assert.equal(buildDrivingMap([shell, place("road")]).lanes.length, 2);
});

test("coastal crossings reach the streets on both banks while the missing span stays open", () => {
  const { objects } = coastalDistrict("coastal_district", 17, 12);
  const graph = buildDrivingMap(objects);
  const streets = new Set(objects.filter(o => o.piece === "coastal-road").map(o => o.id));
  const intact = objects.filter(o => ["coastal-bridge", "coastal-land-bridge"].includes(o.piece));
  assert.equal(intact.length, 3);
  for (const item of intact) {
    const lanes = graph.lanes.filter(l => l.road === item.id);
    assert.equal(lanes.length, 2);
    assert.equal(new Set(lanes.flatMap(l => l.next.map(i => graph.lanes[i].road)).filter(id => streets.has(id))).size, 2);
    assert.ok(lanes.every(l => Math.abs(l.start.y - 12.08) < .001));
  }
  const broken = new Set(objects.filter(o => o.piece === "coastal-broken-bridge").map(o => o.id));
  assert.equal(broken.size, 2);
  for (const id of broken) {
    const lanes = graph.lanes.filter(l => l.road === id);
    assert.ok(lanes.some(l => !l.next.length));
    assert.ok(lanes.every(l => Math.abs(l.start.x - l.end.x) < .001 && l.start.z * l.end.z > 0));
  }
});

test("each lift rotates about its bank, joins the opposite leaf and closes independently", () => {
  const { objects } = harborCanal("fleet", 7).authored_layout;
  const leaves = objects.filter(o => o.piece === "canal-lift");
  assert.equal(leaves.length, 2);
  const graph = buildDrivingMap(objects);
  for (const leaf of leaves) {
    const other = leaves.find(o => o !== leaf);
    const lanes = graph.lanes.filter(l => l.road === leaf.id);
    assert.equal(lanes.length, 2);
    assert.ok(lanes.some(l => l.next.some(n => graph.lanes[n].road === other.id)));
    assert.ok(lanes.some(l => l.next.some(n => objects.find(o => o.id === graph.lanes[n].road).piece === "coastal-road")));
    const closed = buildDrivingMap(objects, new Set([leaf.id]));
    assert.ok(!closed.lanes.some(l => l.road === leaf.id));
    assert.ok(closed.lanes.some(l => l.road === other.id && !l.next.length));
  }
});

test("viaduct approaches use supported inside corners and never jump to lower roads", () => {
  const { objects } = harborExchange();
  const deck = objects.find(o => o.piece === "excavated-road" && o.position[1] > 9);
  const ramps = objects.filter(o => o.piece === "exchange-ramp");
  const graph = buildDrivingMap(objects);
  for (const ramp of ramps) {
    const other = ramps.find(o => o !== ramp);
    const start = graph.lanes.findIndex(l => l.road === ramp.id && l.start.y < l.end.y);
    const end = graph.lanes.findIndex(l => l.road === other.id && l.start.y > l.end.y);
    const path = lanePath(graph, { lane: start, t: 0 }, { lane: end, t: 1 });
    assert.deepEqual(path.map(i => graph.lanes[i].road), [ramp.id, deck.id, deck.id, deck.id, other.id]);
    for (const i of path.slice(1, -1)) {
      const l = graph.lanes[i];
      assert.equal(l.next.length, 1);
      for (const p of [l.start, l.end, ...laneTurn(l, graph.lanes[l.next[0]])]) {
        if (p.z >= deck.position[2] - deck.size[0] / 2)
          assert.ok(Math.abs(p.x) + .85 <= deck.size[2] / 2);
      }
    }
  }
  for (const [lift, shift, closed] of [[3, 0, false], [0, 1, false], [0, 0, true]]) {
    const moved = { ...deck, position: [0, deck.position[1] + lift, deck.position[2] + shift] };
    const graph = buildDrivingMap([...ramps, moved], new Set(closed ? [deck.id] : []));
    assert.ok(graph.lanes.every(l => !l.next.length));
  }
});
