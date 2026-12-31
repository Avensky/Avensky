import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { sweep } from "./fixtures/905-opening-sweep.mjs";

await RAPIER.init();

test("a narrow barrier between two clear poses is still reported", () => {
  const world = new RAPIER.World({x:0,y:0,z:0});
  try {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    body.userData = {id:"midpoint"};
    world.createCollider(RAPIER.ColliderDesc.cuboid(.01,1,.1), body);
    world.step();
    const vehicle = { halfLength:.2, halfWidth:.1, poses:[[-1,0,0,0],[1,0,0,0]] };
    assert.deepEqual(sweep(world, vehicle).firstHit, {interval:0,barrier:"midpoint"});
    vehicle.poses = [[-1,0,1,Math.PI-.001],[1,0,1,-Math.PI+.001]];
    const clear = sweep(world, vehicle);
    assert.equal(clear.hitIntervals,0);
    assert.ok(clear.maxPaddingM > 0 && clear.maxPaddingM < .001);
  } finally { world.free(); }
});

test("rotation about a stationary center can sweep a corner over a barrier", () => {
  const world = new RAPIER.World({ x:0, y:0, z:0 });
  try {
    const post = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(.65,0,.65));
    post.userData = { id:"inside-turn" };
    world.createCollider(RAPIER.ColliderDesc.cuboid(.01,1,.01), post);
    world.step();
    const verify = angles => sweep(world, {
      halfLength:1, halfWidth:.1, poses:angles.map(yaw => [0,0,0,yaw]),
    }).hitIntervals;
    assert.equal(verify([0,0]),0);
    assert.equal(verify([Math.PI/2,Math.PI/2]),0);
    assert.equal(verify([Math.PI/4,Math.PI/4]),1);
    assert.equal(verify([0,Math.PI/2]),1);
  } finally { world.free(); }
});
