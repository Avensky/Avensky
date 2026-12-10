import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import route from "./fixtures/regional-coastal-route.json" with {type:"json"};
import { coastalRouteCourse } from "../src/worldBuilder/generation/regionalCoastalRouteDocument.ts";
import { roadSurfaceSection, uncoveredSpans } from "../scripts/road-surface-seams.mjs";

test("a surface section merges nested triangles but preserves sub-millimetre cracks",()=>{
  const slab=(a,b)=>({
    vertices:[[-1,0,a],[1,0,a],[-1,0,b],[1,0,b]],indices:[[0,2,1],[1,2,3]]
  });
  const pieces=[slab(4.00015,6),slab(0,4),slab(1,1.5)];
  const gaps=uncoveredSpans(pieces,0);
  assert.equal(gaps.length,1);
  assert.ok(Math.abs(gaps[0].widthM-.00015)<1e-10);
  assert.deepEqual(gaps[0].before,[1,1]);
  assert.deepEqual(gaps[0].after,[0,0]);
  assert.deepEqual(uncoveredSpans([...pieces,slab(4,5)],0),[]);
  assert.throws(()=>uncoveredSpans(pieces,2),/No surface/);
});

test("hillside road face intervals agree with both course lookup and isolated Rapier rays",async t=>{
  const road=route.authored_layout.objects.find(o=>o.id==="u4-coastal-road-hillside");
  // Cross-section through the reported chassis Z, not a reconstructed wheel pose.
  const {faces,gaps}=roadSurfaceSection(road,-2.055);
  const course=coastalRouteCourse(route);
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  try {
    const angle=road.yaw*Math.PI/360;
    const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...road.position)
      .setRotation({x:0,y:Math.sin(angle),z:0,w:Math.cos(angle)}));
    for (const {vertices,indices} of faces)
      world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(vertices.flat()),Uint32Array.from(indices.flat())),body);
    world.step();
    // Keep both side controls even when a future collider revision closes every crack.
    function check(x,z,expected) {
      const hit=world.castRay(new RAPIER.Ray({x,y:8,z},{x:0,y:-1,z:0}),2,true);
      assert.equal(!!hit,expected,"Rapier at "+x);
      assert.equal(!!course.supportAt(x,z),expected,"course at "+x);
    }
    check(249.554,42.055,true);
    check(249.556,42.055,true);
    t.diagnostic(JSON.stringify(gaps));
    assert.ok(gaps.length<=4);
    for (const gap of gaps) {
      assert.ok(gap.widthM<.00019);
      check(gap.x,gap.z,false);
      check(gap.x-.001,gap.z,true);
      check(gap.x+.001,gap.z,true);
    }
  } finally {
    world.free();
  }
});
