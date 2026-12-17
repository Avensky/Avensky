import test from "node:test";
import assert from "node:assert/strict";
import { addPiece, emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { fixtureDamage, fixtureFeed } from "../src/worldBuilder/generation/fixturePieces.ts";
import { dressHarbor } from "../src/worldBuilder/generation/harborStreet.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { parkingReturns, aisle, half, stall } from "../src/worldBuilder/generation/passParking.ts";
import { roadSocket } from "../src/worldBuilder/generation/transport.ts";
import { railObjects } from "../src/worldBuilder/fences/railRuns.ts";

const recipe = { seed: 1, biome: "forest", levels: 2, flicker: true };
const layout = mountainPass(recipe);
const guides = layout.objects.filter(o => o.piece === "pass-marker");

test("all three placeable fixtures have independent impact settings, including Harbor defaults", () => {
  for (const [piece, hp] of [["lamp", 12], ["harbor-lamp", 12], ["pass-marker", 6]]) {
    const draft = addPiece(emptyLayout("coastal_district"), piece, [0,0,0]);
    const placed = addPiece(draft, piece, [4,0,0], 90);
    const [a, b] = placed.objects;
    assert.ok(a.solid && a.destruction.enabled && a.destruction.hp === hp);
    assert.deepEqual(a.destruction, b.destruction);
    assert.notEqual(a.destruction, b.destruction);
    a.destruction.enabled = false;
    assert.equal(parseLayout(placed).objects[0].destruction.enabled, false);
    assert.ok(b.destruction.enabled);
  }
  assert.equal(fixtureDamage("bollard"), undefined);
  assert.deepEqual(fixtureDamage("highway-lamp"), fixtureDamage("lamp"));
  const objects = [];
  dressHarbor(objects);
  const lamps = objects.filter(o => o.piece === "harbor-lamp");
  assert.equal(lamps.length, 14);
  assert.ok(lamps.every(o => o.solid && o.destruction.enabled && o.destruction.hp === 12));
  assert.equal(new Set(lamps.map(o => o.destruction)).size, 14);
});

test("each Summit feed powers one or two adjacent non-solid strips on its own side", () => {
  assert.ok(layout.objects.length <= 1900);
  assert.equal(guides.length, 16);
  assert.equal(fixtureFeed("east-bore-light-2-9"), "east-feed-bore-light-2-8");
  assert.equal(fixtureFeed("unrelated"), undefined);
  const strips = layout.objects.filter(o => ["pass-light","pass-flicker"].includes(o.piece));
  assert.equal(strips.length, 30);
  const feeds = Map.groupBy(strips, o => fixtureFeed(o.id));
  assert.equal(feeds.size, guides.length);
  for (const post of guides) {
    assert.ok(post.solid && post.destruction.enabled && post.destruction.hp === 6);
    assert.equal(post.parts.at(-1).solid, false);
    const row = feeds.get(post.id);
    assert.ok(row.length >= 1 && row.length <= 2);
    for (const lamp of row) {
      assert.ok(!lamp.solid && !lamp.destruction);
      assert.ok(Math.abs(lamp.position[2] - post.position[2]) <= 12);
      assert.ok(lamp.position[0] * post.position[0] >= 0);
    }
  }
  const single = mountainPass({...recipe, levels: 1, flicker: false});
  assert.equal(single.objects.filter(o => o.piece === "pass-marker").length, 12);
  assert.ok(!single.objects.some(o => o.id.startsWith("feed-garage-")));
});

test("posts sit on the measured deck, outside rails, escape path, parking starts and pillars", () => {
  const floor = roadSocket(layout.objects.find(o => o.id === "bore"), false).point[1];
  const rails = railObjects(layout.objects).filter(o => o.piece === "highway-guardrail");
  const returns = parkingReturns(layout.objects);
  const piers = layout.objects.filter(o => o.model?.asset === "wb-parking-pillar-pt01");
  assert.equal(piers.length, 10);
  for (const post of guides) {
    const [x,y,z] = post.position, radius = post.size[0]/2;
    // Summit rails run along local X. Test the entire bounding box, including the feet.
    for (const rail of rails) {
      const a = rail.yaw * Math.PI / 180, dx = x - rail.position[0], dz = z - rail.position[2];
      const along = Math.abs(dx * Math.cos(a) - dz * Math.sin(a));
      const across = Math.abs(dx * Math.sin(a) + dz * Math.cos(a));
      assert.ok(along > rail.size[0]/2 + radius || across > rail.size[2]/2 + radius, rail.id);
    }
    if (post.id.startsWith("feed-bore-")) {
      assert.equal(y, floor);
      assert.ok(Math.abs(x) - radius > 5 && Math.abs(x) + radius < 6);
      assert.ok(Math.abs(z - 167.5) > 1 + radius);
    } else {
      assert.equal(y, 0);
      assert.ok(Math.abs(x) + radius < half && Math.abs(x) - radius > aisle/2);
      assert.ok(returns.every(bay => Math.abs(z - bay.position[2]) >= stall/2 - 1e-6));
      assert.ok(piers.every(pier => Math.abs(z - pier.position[2]) > pier.size[2]/2 + radius));
    }
  }
});
