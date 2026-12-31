import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {castSurface,measureGardensCrossing} from "./fixtures/gardens-level-crossing.mjs";

test("a lower road hit is distinguishable from a missed ray or an upper deck",async()=>{
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  try {
    const probe={x:0,y:42,z:0};
    assert.equal(castSurface(world,probe),null);
    for (const y of [0,42]) {
      const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,y-0.5,0));
      body.userData={id:"road-"+y};
      world.createCollider(RAPIER.ColliderDesc.cuboid(3,0.5,3),body);
      world.step();
      const hit=castSurface(world,probe);
      assert.equal(hit.id,body.userData.id);
      assert.equal(hit.supportsGps,y===42);
      assert.ok(Math.abs(hit.dropM-(42-y))<1e-4);
    }
  } finally {world.free();}
});

test("Gardens seam compares identical footprint positions against both collider sets",async()=>{
  const report=await measureGardensCrossing();
  assert.equal(report.tires.length,4);
  assert.equal(report.intact.length,report.closed.length);
  assert.ok(report.intact.every(h=>h.supportsGps));
  assert.ok(report.closed.every(h=>h?.id!==report.removed));
});
