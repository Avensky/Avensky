import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { binary, withDrivers } from "./driver-fixture.mjs";

test("two signed-in drivers share Tech Yard arrivals, Uri's conversation and one committed key handoff", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the built staging-capable server",
  timeout: 100_000,
}, () => withDrivers(async (connect, drivers) => {
    const a = await connect("YardA", "male"), b = await connect("YardB", "female");
    const world = a.latest.get("social_state").data.garage_world_id;
    assert.equal(world, b.latest.get("social_state").data.garage_world_id);
    const joins = await Promise.all([a.ok("world_join", { world_id: world }), b.ok("world_join", { world_id: world })]);
    for (const admission of joins) assert.equal(admission.map, "harbor_gate");
    for (const [driver, vehicle] of [[a, "sierra"], [b, "brz"]]) {
      const response = driver.wait(packet => ["spawn_ready", "spawn_error"].includes(packet.type));
      driver.send({ type: "spawn_request", map: "harbor_gate", vehicle, mode: "sandbox" });
      const spawned = await response;
      assert.equal(spawned.type, "spawn_ready", spawned.message);
      assert.equal(spawned.vehicle, vehicle);
    }
    await Promise.all(drivers.map(driver => driver.wait(packet => packet.type === "snapshot" && packet.data.entities.length === 2)));
    const cars = drivers.map(driver => driver.vehicle());
    assert(cars.every(Boolean));
    const separation = Math.hypot(cars[0].position[0] - cars[1].position[0], cars[0].position[2] - cars[1].position[2]);
    assert(separation > 3.5, "arrivals occupy separate authored bay spaces");
    assert.equal(a.latest.get("map_snapshot").data.map_revision, b.latest.get("map_snapshot").data.map_revision);

    await pause(500); // Let the real suspension settle before asking to exit.
    for (const driver of drivers) {
      const result = driver.wait(packet => packet.type === "hub_result" && packet.request === 1);
      driver.send({ type: "hub_interact", world_id: world, request: 1 });
      const reply = await result;
      assert.equal(reply.walking, true, reply.message);
    }
    // Debug CI can run at 10 ticks/s. Allow 35 s for the 348-tick exit
    // plus scheduling margin. Both drivers must still finish and be grounded.
    await Promise.all(drivers.map(driver => driver.wait(packet => packet.type === "hub_actors"
      && packet.actors.length === 2
      && packet.actors.every(actor => !actor.transition && actor.grounded), 45_000)));
    const initial = await Promise.all(drivers.map(driver => driver.ok("uri_get")));
    for (const value of initial) assert.equal(value.uri.stage, "meet");
    const uri = initial[0].uri, mutation = { world_id: world, revision: uri.revision };
    const layout = a.latest.get("map_snapshot").data.authored_layout;
    const uriAnchor = layout.objects.find(object => object.id === "quest-uri");
    const offset = uri.npc.position.map((value, axis) => value - uriAnchor.position[axis]);
    const point = id => layout.objects.find(object => object.id === id).position.map((value, axis) => value + offset[axis]);
    const receiving = point("tech-yard-uri-approach");
    const forecourt = Math.max(...cars.map(car => car.position[2]
      + (car.collider.chassis_offset?.[2] ?? 0) + car.collider.chassis_half_extents[2])) + 1.4;
    // Clear the front of the parked vehicle, pass the actual bay, and use the
    // public forecourt beyond both car noses. Uri's final position comes from
    // the admitted map; a shorter car must not cut across the longer neighbor.
    for (const driver of drivers) {
      await driver.walkTo(world, driver.feet().feet[0], forecourt);
      await driver.walkTo(world, receiving[0], forecourt);
      await driver.walkTo(world, receiving[0], receiving[2]);
    }
    assert.equal((await a.ok("uri_talk", mutation)).uri.npc.owned, true);
    const occupied = await b.request("uri_talk", mutation);
    assert.equal(occupied.ok, false, "a second career cannot take an occupied NPC turn");
    const bystanderHandoff = b.wait(packet => packet.type === "social_state" && packet.data.uri?.handoff?.player_id === a.self());
    const accepted = (await a.ok("uri_accept", mutation)).uri;
    const sharedHandoff = (await bystanderHandoff).data.uri.handoff;
    assert.equal(accepted.stage, "loaned");
    assert.equal(accepted.loan.vehicle_id, "sierra");
    assert.equal(accepted.loan.lender, "uri");
    assert.equal(accepted.loan.provenance, "shop_demonstrator");
    assert.equal(accepted.handoff.id, sharedHandoff.id, "both clients see the same committed handoff");
    const repeated = (await a.ok("uri_accept", mutation)).uri;
    assert.equal(repeated.loan.id, accepted.loan.id, "retry preserves the original loan");
    if (repeated.handoff) assert.equal(repeated.handoff.id, accepted.handoff.id, "retry cannot create a second handoff");
    const other = (await b.ok("uri_get")).uri;
    assert.equal(other.stage, "meet");
    assert.equal(other.loan, null, "another player's handoff cannot grant this career a loan");
    assert.equal(a.latest.get("social_state").data.profile.progression.cash, 0);
    assert.equal(b.latest.get("social_state").data.profile.progression.cash, 0);
    assert.equal(a.latest.get("social_state").data.current_world_id, world);
    assert.equal(b.latest.get("social_state").data.current_world_id, world);
}));
