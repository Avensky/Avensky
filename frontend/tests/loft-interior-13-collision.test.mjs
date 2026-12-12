import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { emptyLayout, layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit, sceneTemplate } from "../src/worldBuilder/generation/sceneKits.ts";
import survey from "../src/worldBuilder/generation/loftInterior13Layout.json" with { type: "json" };
import { modelAsset, modelSolid } from "../src/worldBuilder/models/modelCatalog.ts";
import { LOFT_INTERIOR_13 } from "../src/worldBuilder/models/loftInterior13.ts";

await RAPIER.init();

const blank = () => emptyLayout("loft_collision_review");
const template = () => sceneTemplate(blank(), LOFT_INTERIOR_13).objects;
const identity = { x: 0, y: 0, z: 0, w: 1 };
const near = (actual, expected, tolerance = .03) => assert.ok(Math.abs(actual - expected) <= tolerance,
  `${actual} must be within ${tolerance} m of ${expected}`);

// Independent Rapier geometry smoke, not authoritative multiplayer evidence.
// Match ModelPlacement.spawn/prepared_shapes: exact catalog triangles, per-axis
// item.size / asset.size, then the placement body's Y rotation and translation.
// No enclosing room hull, global floor, autostep or test-only ramp is supplied.
function collisionWorld(objects = template(), omitShellParts = new Set()) {
  const world = new RAPIER.World({ x: 0, y: -14.5, z: 0 });
  world.timestep = 1 / 60;
  const metadata = new Map();
  for (const item of objects.filter(item => item.solid)) {
    assert.ok(item.model, "The loft smoke must exercise the registered model colliders");
    const asset = modelAsset(item.model.asset);
    assert.ok(asset, item.model.asset);
    const halfYaw = item.yaw * Math.PI / 360;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...item.position)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }));
    for (const [index, part] of asset.colliders.entries()) {
      if (!modelSolid(part.role, item.model) || (asset.id === "loft13-shell" && omitShellParts.has(index))) continue;
      const vertices = part.vertices.map(vertex => vertex.map((value, axis) => value * item.size[axis] / asset.size[axis]));
      const collider = world.createCollider(RAPIER.ColliderDesc.trimesh(
        Float32Array.from(vertices.flat()), Uint32Array.from(part.indices.flat())), body);
      metadata.set(collider.handle, { item, role: part.role, index });
    }
  }
  world.step();
  return { world, metadata };
}

// hub.rs's capsule and walking/gravity values. Rust Rapier 0.22 defaults disable
// autostep, use 45-degree slopes and relative 1% clearance / 20% ground snap.
// Configure these explicitly in the JS Rapier smoke so a test-only step assist
// cannot make the original stair risers appear traversable.
function walk({ world, metadata }, route) {
  const radius = .29, halfSegment = .52, center = radius + halfSegment;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(route[0][0], route[0][1] + center, route[0][2]));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfSegment, radius), body);
  const controller = world.createCharacterController(.01 * center * 2);
  controller.disableAutostep();
  controller.enableSnapToGround(.2 * center * 2);
  controller.setMaxSlopeClimbAngle(Math.PI / 4);
  controller.setMinSlopeSlideAngle(Math.PI / 4);
  world.step();
  let vertical = 0;
  const segments = [], samples = [], contacts = new Set();
  function step(x, z) {
    vertical = Math.max(-24, vertical - 14.5 / 60);
    controller.computeColliderMovement(collider, { x, y: vertical / 60, z }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const movement = controller.computedMovement(), p = body.translation();
    body.setNextKinematicTranslation({ x: p.x + movement.x, y: p.y + movement.y, z: p.z + movement.z });
    if (controller.computedGrounded() && vertical < 0) vertical = 0;
    for (let i = 0; i < controller.numComputedCollisions(); i++) {
      const hit = controller.computedCollision(i), meta = hit.collider && metadata.get(hit.collider.handle);
      if (meta) contacts.add(meta.item.model.asset + ":" + meta.role);
    }
    world.step();
  }
  try {
    for (let i = 0; i < 24; i++) step(0, 0);
    for (const target of route.slice(1)) {
      const initial = body.translation(), span = Math.hypot(target[0] - initial.x, target[2] - initial.z);
      const limit = Math.max(120, Math.ceil((span / 2.45 + 2) * 120));
      let reached = false;
      for (let frame = 0; frame < limit; frame++) {
        const p = body.translation(), dx = target[0] - p.x, dz = target[2] - p.z, distance = Math.hypot(dx, dz);
        if (distance < .035) { reached = true; break; }
        const travel = Math.min(distance, 2.45 / 60);
        step(dx / distance * travel, dz / distance * travel);
        const moved = body.translation();
        samples.push([moved.x, moved.y - center, moved.z]);
      }
      for (let i = 0; i < 12; i++) step(0, 0);
      const p = body.translation();
      segments.push({ target, reached, feet: [p.x, p.y - center, p.z], grounded: controller.computedGrounded() });
      if (!reached) break;
    }
    return { segments, samples, contacts };
  } finally {
    world.removeCharacterController(controller);
    world.removeRigidBody(body);
  }
}

function reachedAll(result, count) {
  assert.equal(result.segments.length, count);
  for (const segment of result.segments) {
    assert.ok(segment.reached, `Blocked before ${segment.target}; stopped at ${segment.feet}`);
    assert.ok(segment.grounded, `Lost support at ${segment.feet}`);
    near(segment.feet[1], segment.target[1]);
  }
}

test("the actual open front doorway clears the walker while the adjacent facade remains solid", t => {
  const { world, metadata } = collisionWorld();
  t.after(() => world.free());
  const sweep = (x, halfHeight = .52) => world.castShape({ x, y: halfHeight + .29 + .03, z: -13.2 }, identity,
    { x: 0, y: 0, z: 1 }, new RAPIER.Capsule(halfHeight, .29), 1.7, true);
  assert.equal(sweep(0), null, "No closed wall or full-room hull may fill the 1.2 m entry");
  const facade = sweep(1.2);
  assert.ok(facade && facade.toi > .1 && facade.toi < .3);
  assert.equal(metadata.get(facade.collider.handle).role, "walls");
  assert.ok(sweep(0, 1), "The lintel must still block a 2.58 m tall capsule");
  // This is aperture clearance. An exterior street/landing is not part of this
  // kit, and no invisible external support plane is added to make it pass.
});

test("the furnished ground floor supports the route from entry to the stair foot", t => {
  const witness = collisionWorld(); t.after(() => witness.world.free());
  const result = walk(witness, [[0, .04, -12], [0, 0, -7], [-3.886, 0, -7], [-3.886, 0, .1]]);
  reachedAll(result, 3);
  assert.ok(result.samples.every(point => point[1] > -.03 && point[1] < .08), "The capsule must stay on the real floor");
  assert.ok(result.contacts.has("loft13-shell:floor"));
});

test("the measured stair walk surface supports ascent, landing turn and descent without autostep", t => {
  const witness = collisionWorld(); t.after(() => witness.world.free());
  const up = walk(witness, [[-3.886, .04, .1], [-3.886, survey.stairs.deckHeight, 6.25], [-2.5, survey.stairs.deckHeight, 6.25]]);
  const down = walk(witness, [[-2.5, survey.stairs.deckHeight + .05, 6.25], [-3.886, survey.stairs.deckHeight, 6.25], [-3.886, 0, -.1]]);
  reachedAll(up, 2); reachedAll(down, 2);
  for (const result of [up, down]) {
    assert.ok(result.samples.length > 100, "Exercise the continuous climb instead of teleporting between floors");
    assert.ok(result.samples.every(point => point[1] >= -.03 && point[1] <= survey.stairs.deckHeight + .08));
    for (let i = 1; i < result.samples.length; i++) {
      assert.ok(Math.abs(result.samples[i][1] - result.samples[i - 1][1]) < .1, "No large step or fall may hide in the climb");
    }
  }
});

test("removing only the supplemental stair ramp reproduces the source riser blockage", t => {
  const shell = modelAsset("loft13-shell"), { rampColliderIndex, landingColliderIndex } = survey.stairs;
  assert.equal(shell.colliders[rampColliderIndex].role, "floor");
  assert.equal(shell.colliders[landingColliderIndex].role, "floor");
  const witness = collisionWorld(template(), new Set([rampColliderIndex, landingColliderIndex]));
  t.after(() => witness.world.free());
  const result = walk(witness, [[-3.886, .04, .1], [-3.886, survey.stairs.deckHeight, 6.25]]);
  assert.equal(result.segments[0].reached, false);
  assert.ok(result.segments[0].feet[2] < .4 && result.segments[0].feet[1] < .1,
    "The source's first riser blocks this no-autostep controller; the positive test needs the installed ramp");
});

test("the mezzanine guard and outer wall stop walking without losing floor support", t => {
  const witness = collisionWorld(); t.after(() => witness.world.free());
  const guard = walk(witness, [[-2.5, survey.stairs.deckHeight + .05, 6.25], [-2.5, survey.stairs.deckHeight, 4.5]]).segments[0];
  assert.equal(guard.reached, false);
  assert.ok(guard.feet[2] > 5.7 && guard.feet[2] < 6 && guard.grounded);
  near(guard.feet[1], survey.stairs.deckHeight);
  const wall = walk(witness, [[-3.7, .04, -10], [-5.8, 0, -10]]).segments[0];
  assert.equal(wall.reached, false);
  assert.ok(wall.feet[0] > -4.4 && wall.feet[0] < -4.2 && wall.grounded);
  near(wall.feet[1], 0);
});

test("a saved moved sofa's solid footprint follows its translation, rotation and scale", t => {
  const placed = placeSceneKit(blank(), LOFT_INTERIOR_13, null, [0, 0, 0]).layout;
  const sofa = placed.objects.find(item => item.id.endsWith("loft13-sofa-b"));
  assert.ok(sofa);
  const edited = updatePiece(placed, sofa.id, { position: [18, 2, 14], yaw: 90,
    size: sofa.size.map((value, axis) => value * (axis === 0 ? 1.25 : 1)) });
  const restored = parseLayoutText(layoutJSON(edited));
  const moved = restored.objects.find(item => item.id === sofa.id);
  const witness = collisionWorld([moved]); t.after(() => witness.world.free());
  const down = (x, z) => witness.world.castRay(new RAPIER.Ray({ x, y: 5, z }, { x: 0, y: -1, z: 0 }), 6, true);
  assert.equal(down(sofa.position[0], sofa.position[2]), null, "Moving furniture must not leave its old collision behind");
  const center = down(18, 14), longEnd = down(18, 15.3);
  assert.ok(center && longEnd, "The rotated, enlarged long edge must support physical contact");
  near(5 - center.toi, 2 + modelAsset(moved.model.asset).bounds.max[1], .002);
  assert.equal(witness.metadata.get(longEnd.collider.handle).item.id, sofa.id);
  assert.equal(down(19.1, 14), null, "The old unrotated long edge must no longer be solid");
  assert.equal(down(18, 15.6), null, "The collider must stop at the edited sofa's real endpoint");
});
