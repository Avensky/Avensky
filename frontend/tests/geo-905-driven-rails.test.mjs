import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {measureRailTraces} from "../scripts/905-driven-rails.mjs";
const box=(id,x)=>({id,solid:true,yaw:0,size:[1,1,1],position:[x,0,0],
  parts:[{shape:"box",position:[0,0,0],size:[1,1,1]}]});
test("server collider poses preserve rotation and elevation when measuring signed rail separation",async()=>{
  await RAPIER.init();
  const objects=[box("remote",12),box("near",0)];
  const measure=(poses)=>measureRailTraces(objects,[{half:[.5,.5,1.5],poses}])[0];
  const poses=[[1.75,0,0,0,0,0,1],[1.75,0,0,0,Math.SQRT1_2,0,Math.SQRT1_2]];
  const clear=measure([poses[0]]);
  assert.equal(clear.contactTicks,0);
  assert.ok(Math.abs(clear.minimum.distanceM-.75)<.001);
  const rotated=measure(poses);
  assert.deepEqual([rotated.contactTicks,rotated.minimum.id,rotated.minimum.tick],[1,"near",2]);
  assert.ok(Math.abs(rotated.minimum.distanceM+.25)<.001);
  const high=measure([[0,5,0,0,0,0,1]]);
  assert.ok(Math.abs(high.minimum.distanceM-4)<.001);
  assert.throws(()=>measure([[1,0,0,0,0,0,0]]));
});
