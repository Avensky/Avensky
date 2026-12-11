// Query the actual server chassis pose at each completed tick against a
// separate Rapier rail scene. The rails cannot deflect the replay vehicle.
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";

export function measureRailTraces(objects,traces) {
  assert.ok(objects.length && objects.every(o=>o.solid));
  const world=makeWorld({objects});
  try {
    return traces.map(({half,poses})=>{
      assert.ok(half.length===3 && half.every(v=>Number.isFinite(v) && v>0) && poses.length);
      const shape=new RAPIER.Cuboid(...half),radius=Math.hypot(...half);
      let minimum=null,contactTicks=0;
      for (const [i,pose] of poses.entries()) {
        assert.ok(pose.length===7 && pose.every(Number.isFinite));
        const [x,y,z,qx,qy,qz,qw]=pose,position={x,y,z},rotation={x:qx,y:qy,z:qz,w:qw};
        assert.ok(Math.abs(Math.hypot(qx,qy,qz,qw)-1)<1e-4);
        let closest=null;
        // The sphere contains the rotated chassis. Expanding by the
        // prediction distance admits every part that could be nearer.
        for (let reach=1;!closest && reach<=1024;reach*=2) {
          const bound=radius+reach+.001;
          world.collidersWithAabbIntersectingAabb(position,{x:bound,y:bound,z:bound},c=>{
            const hit=c.contactShape(shape,position,rotation,reach);
            if (hit && Number.isFinite(hit.distance) && hit.distance<=reach) {
              const id=c.parent().userData.id;
              if (!closest || hit.distance<closest.distanceM || (hit.distance===closest.distanceM && id<closest.id))
                closest={distanceM:hit.distance,id};
            }
            return true;
          });
        }
        assert.ok(closest,"no rail within the synthetic fixture search area");
        if (closest.distanceM<=0) contactTicks++;
        if (!minimum || closest.distanceM<minimum.distanceM) minimum={...closest,tick:i+1};
      }
      return {samples:poses.length,contactTicks,minimum};
    });
  } finally { world.free(); }
}
