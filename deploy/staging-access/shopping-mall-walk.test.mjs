import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, readFile, stat, writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import test from "node:test";
import { parseLayout } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { mapExport, withLayoutMap } from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import { shoppingMallReviewRoute } from "../../frontend/src/worldBuilder/generation/shoppingMallScene.ts";
import { decodeMallCollision, shoppingMallDescriptor } from "../../frontend/src/worldBuilder/models/shoppingMallCatalog.ts";
import { binary, spawnGroundedPair, withDrivers } from "./driver-fixture.mjs";
import { apronApproach, mallNetworkPlan, rampSupportDestinations, walkingDestinations } from "./shopping-mall-walk-plan.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const requiredPath = name => {
  const value = process.env[name];
  assert(value && isAbsolute(value), "Set " + name + " to its absolute trusted-runner path");
  return value;
};
const currentOrNext = (driver, type, accepts = () => true) => {
  const current = driver.latest.get(type);
  return current && accepts(current) ? Promise.resolve(current) : driver.wait(packet => packet.type === type && accepts(packet));
};
// This is an opt-in trusted-main command, not a skippable public PR test.
// Missing binaries/private inputs fail. It sends only ordinary editor, vehicle
// exit and walking messages; it never places/teleports an actor or adds a floor.
test("two signed-in players walk the real mall, observe its upper floor and reconnect without respawning", { timeout: 600_000 }, async t => {
  const reportPath = requiredPath("AVENSKY_MALL_NETWORK_REPORT_PATH");
  const started = Date.now();
  const report = { schemaVersion: 1, collection: "shopping-mall-network", status: "failed", passed: false,
    sourceCommit: process.env.GITHUB_SHA ?? null, workflowRunId: process.env.GITHUB_RUN_ID ?? null,
    scope: "native server, normal socket controls and two clients; no renderer or device measurement",
    phase: "inputs", checkpoints: [], observations: {}, reconnect: null };
  try {
    assert(binary && isAbsolute(binary), "Set AVENSKY_TEST_GAME_BIN to the built production server");
    await access(binary, constants.X_OK);
    const collisionPath = requiredPath("AVENSKY_MALL_COLLISION_PATH");
    const layoutPath = requiredPath("AVENSKY_MALL_LAYOUT_PATH"), reviewPath = requiredPath("AVENSKY_MALL_REVIEW_PATH");
    const [layoutBytes, reviewBytes] = await Promise.all([readFile(layoutPath), readFile(reviewPath)]);
    const layout = parseLayout(JSON.parse(layoutBytes)), review = JSON.parse(reviewBytes);
    assert.deepEqual(review, shoppingMallReviewRoute(layout), "Use the review bound to this exact saved layout and committed mall revision");
    const collision = await stat(collisionPath);
    assert(collision.isFile());
    assert.equal(collision.size, review.collision.size);
    const collisionBytes = await readFile(collisionPath);
    assert.equal(collisionBytes.length, review.collision.size);
    assert.equal(sha256(collisionBytes), review.collision.sha256);
    const colliders = decodeMallCollision(JSON.parse(collisionBytes), shoppingMallDescriptor);
    const plan = mallNetworkPlan(layout, review);
    const southDestinations = rampSupportDestinations(walkingDestinations(plan.south), colliders);
    const document = JSON.parse(mapExport(withLayoutMap({ schema_version: 2, map_id: layout.map_id,
      coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" }, cell: [1000, 1000],
      surface: { road_y: 0 }, layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
      visuals: [], roads: [], buildings: [], metadata: { name: "Shopping mall network review" },
    }, plan.layout)));
    report.binding = { sourceSha256: review.source_sha256, collisionSha256: review.collision.sha256,
      collisionBytes: collision.size, reviewSha256: sha256(reviewBytes), layoutSha256: sha256(layoutBytes),
      appliedDocumentSha256: sha256(JSON.stringify(document)), sourceWaypoints: { south: plan.south.length, north: plan.north.length },
      rampSupport: { basis: "hash-verified upward-facing floor triangles", maximumSurveyDifference: 1,
        destinations: southDestinations.filter(point => point.support).map(point => ({ waypoint: point.id,
          expectedFeet: point.position, ...point.support })) } };
    await withDrivers(async connect => {
      const first = await connect("MallFirst", "female"), second = await connect("MallSecond", "male");
      const map = document.map_id;
      const { world_id } = await first.ok("world_create", { map, name: "Mall network review", listed: true });
      report.phase = "save-and-reopen";
      await first.ok("mode_join", { mode: "editor", hero: "brz", map });
      await first.ok("editor_apply", { world_id, document });
      await first.ok("mode_leave");
      await first.ok("mode_join", { mode: "editor", hero: "brz", map });
      const saved = await first.ok("editor_document_get", { world_id, map });
      assert.deepEqual(saved.document.authored_layout, document.authored_layout);
      await first.ok("mode_leave");
      report.savedLayoutReadback = true;
      await spawnGroundedPair([first, second], world_id, map);
      let [south, north] = [first, second].sort((a, b) => b.vehicle().position[2] - a.vehicle().position[2]);
      const players = () => [["south", south], ["north", north]];
      const snapshot = driver => {
        const packet = driver.latest.get("map_snapshot");
        assert.equal(packet.world_id, world_id);
        const mall = packet.data.authored_layout.objects.find(object => object.model?.asset === "shopping-mall-galleria");
        assert.equal(mall?.model.source_sha256, review.source_sha256);
        assert.equal(packet.data.authored_layout.ground, false);
        assert.equal(packet.data.authored_layout.repeat, false);
        return packet.data;
      };
      const mapRevision = snapshot(south).map_revision;
      assert(typeof mapRevision === "string" && mapRevision.length > 0);
      assert.equal(snapshot(north).map_revision, mapRevision);
      report.world = { map, mapRevision };
      report.phase = "car-exits";
      for (const [label, driver] of players()) {
        const expectedZ = label === "south" ? 76 : -76;
        assert(Math.abs(driver.vehicle().position[0] - 4) < .75 && Math.abs(driver.vehicle().position[2] - expectedZ) < .75,
          "Both cars must start at the authored supported apron positions");
        const reply = driver.wait(packet => packet.type === "hub_result" && packet.request === 1);
        driver.send({ type: "hub_interact", world_id, request: 1 });
        const result = await reply;
        assert.equal(result.walking, true, result.message);
      }
      await Promise.all(players().map(([, observer]) => observer.wait(packet => packet.type === "hub_actors"
        && packet.world_id === world_id && players().every(([, player]) => packet.actors.some(actor =>
          actor.id === player.self() && actor.grounded && !actor.transition && Math.abs(actor.feet[1]) < .2)), 45_000)));
      let observationFailure = null;
      const subscriptions = [];
      const watch = (label, observer) => subscriptions.push(observer.subscribe(packet => {
        if (packet.type !== "hub_actors" || packet.world_id !== world_id) return;
        for (const [subject, driver] of players()) {
          const actor = packet.actors.find(value => value.id === driver.self());
          if (!actor) continue;
          const key = label + "-sees-" + subject;
          const row = report.observations[key] ??= { frames: 0, groundedFrames: 0, minFeetY: Infinity, maxFeetY: -Infinity, firstTick: packet.tick, lastTick: packet.tick };
          row.frames++; row.groundedFrames += Number(actor.grounded); row.lastTick = packet.tick;
          row.minFeetY = Math.min(row.minFeetY, actor.feet[1]); row.maxFeetY = Math.max(row.maxFeetY, actor.feet[1]);
          if (!actor.feet.every(Number.isFinite) || actor.feet[1] < -.4 || actor.feet[1] > 6.2)
            observationFailure ??= "Observed walker left the mall's supported vertical envelope";
        }
      }));
      for (const [label, driver] of players()) watch(label, driver);
      const observeAt = async (label, driver, point) => {
        const observers = players();
        const before = observers.map(([, observer]) => observer.latest.get("hub_actors")?.tick ?? -1);
        const toleranceY = point.level === "ramp" ? .28 : .2;
        const views = await Promise.all(observers.map(async ([name, observer], index) => {
          const frame = await observer.wait(packet => packet.type === "hub_actors" && packet.world_id === world_id
            && packet.tick > before[index] && packet.actors.some(actor => actor.id === driver.self()
              && actor.grounded && !actor.transition
              && Math.hypot(actor.feet[0] - point.position[0], actor.feet[2] - point.position[2]) < .5
              && Math.abs(actor.feet[1] - point.position[1]) < toleranceY));
          const actor = frame.actors.find(value => value.id === driver.self());
          return { observer: name, tick: frame.tick, feet: actor.feet, grounded: actor.grounded };
        }));
        assert.equal(observationFailure, null);
        report.checkpoints.push({ walker: label, waypoint: point.id, expectedFeet: point.position, support: point.support, views });
        return views;
      };
      const move = async (label, driver, point) => {
        assert.equal(observationFailure, null);
        report.activeWaypoint = { walker: label, waypoint: point.id, expectedFeet: point.position, support: point.support };
        await driver.walkTo(world_id, point.position[0], point.position[2]);
        return observeAt(label, driver, point);
      };
      try {
        report.phase = "apron-approaches";
        for (const [label, driver] of players()) {
          const approach = plan[label][0];
          const lead = apronApproach(driver.vehicle(), driver.feet().feet, approach, label);
          for (const point of walkingDestinations(lead).slice(1)) await move(label, driver, point);
        }
        report.phase = "north-entry";
        for (const point of walkingDestinations(plan.north).slice(1)) await move("north", north, point);
        report.phase = "south-round-trip";
        for (const point of southDestinations.slice(1)) {
          await move("south", south, point);
          if (point.id !== "east-gallery-middle" || report.reconnect) continue;
          report.phase = "upper-floor-reconnect";
          const priorFeet = [...south.feet().feet], priorPlayer = south.self(), reconnect = south.reconnect;
          assert.equal(typeof reconnect, "function");
          await south.close();
          south = await reconnect();
          watch("south", south);
          const restored = await currentOrNext(south, "session_restored");
          assert.equal(restored.preserved, true, restored.reason);
          assert.equal(restored.reason, "PRESERVED");
          await currentOrNext(south, "welcome", packet => typeof packet.player_id === "string" && packet.player_id !== priorPlayer);
          await currentOrNext(south, "map_snapshot", packet => packet.world_id === world_id);
          assert.equal(snapshot(south).map_revision, mapRevision);
          const views = await observeAt("south", south, point);
          for (const view of views) assert(Math.hypot(...view.feet.map((value, axis) => value - priorFeet[axis])) < .15,
            "Reconnect must preserve the walker on the upper gallery rather than its parked car spawn");
          await north.wait(packet => packet.type === "hub_actors" && packet.world_id === world_id
            && !packet.actors.some(actor => actor.id === priorPlayer)
            && packet.actors.some(actor => actor.id === south.self() && actor.grounded && !actor.transition));
          report.reconnect = { preserved: true, worldPreserved: true, mapRevisionPreserved: true, priorFeet, views };
          report.phase = "south-round-trip";
        }
        assert(report.reconnect?.preserved, "The complete route must include an upper-floor reconnect");
        for (const row of Object.values(report.observations)) assert(row.frames > 0 && row.groundedFrames > 0 && row.lastTick > row.firstTick);
        assert.equal(observationFailure, null);
        report.activeWaypoint = null;
        report.phase = "complete";
      } finally {
        report.lastPeerViews = players().map(([observerName, observer]) => {
          const frame = observer.latest.get("hub_actors");
          return { observer: observerName, tick: frame?.tick ?? null,
            actors: players().map(([walker, driver]) => {
              const actor = frame?.actors.find(value => value.id === driver.self());
              let supportAtFeet;
              const active = report.activeWaypoint;
              if (actor && active?.walker === walker && active.support) {
                try {
                  const [surface] = rampSupportDestinations([{ id: "observed-" + active.waypoint, level: "ramp",
                    position: [actor.feet[0], active.support.nominalY, actor.feet[2]],
                  }], colliders);
                  supportAtFeet = { ...surface.support, position: surface.position,
                    feetClearance: actor.feet[1] - surface.position[1] };
                } catch { supportAtFeet = { unresolved: true }; }
              }
              return { walker, feet: actor?.feet ?? null, grounded: actor?.grounded ?? null,
                transitioning: Boolean(actor?.transition), supportAtFeet };
            }) };
        });
        for (const stop of subscriptions) stop();
      }
    });
    report.status = "passed"; report.passed = true;
    t.diagnostic("Verified the real mall through saved editor layout, two normal car exits, both entrances, the upper-gallery round trip and walking reconnect.");
  } finally {
    report.elapsedMilliseconds = Date.now() - started;
    if (!report.passed) report.errorCode = "network-walk-incomplete";
    await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  }
});
