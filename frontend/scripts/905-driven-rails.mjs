// Query the actual server chassis pose at each completed tick against a
// separate Rapier rail scene. The rails cannot deflect the replay vehicle.
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "../tests/fixtures/threeCityCollisionWorld.mjs";

export function measureRailTraces(objects,traces,{clearanceToleranceM=null}={}) {
  assert.ok(objects.length && objects.every(o=>o.solid));
  assert.ok(clearanceToleranceM===null || (Number.isFinite(clearanceToleranceM) && clearanceToleranceM>0));
  const world=makeWorld({objects});
  try {
    return traces.map(({half,poses})=>{
      assert.ok(half.length===3 && half.every(v=>Number.isFinite(v) && v>0) && poses.length);
      const shape=new RAPIER.Cuboid(...half),radius=Math.hypot(...half);
      let minimum=null,contactTicks=0;
      function nearest(pose) {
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
        return closest;
      }

      // This bounds a rigid box only on the specified interpolation:
      // linear centre travel and shortest-arc rotation between recorded poses.
      const intervals={clear:0,overlap:0,unresolved:0,firstConcern:null,minCertifiedM:null,controllingClearInterval:null};
      const endpoints=poses.map(nearest);
      let sampledUpperM=endpoints.reduce((best,hit)=>Math.min(best,hit.distanceM),Infinity);
      function inspect(a,b,left,right,depth,start,end) {
        if (left.distanceM<=0) return {kind:"overlap",rail:left.id,fraction:start};
        if (right.distanceM<=0) return {kind:"overlap",rail:right.id,fraction:end};
        const qa=a.slice(3),qb=b.slice(3);
        const normA=Math.hypot(...qa),normB=Math.hypot(...qb);
        const cosine=qa.reduce((sum,v,i)=>sum+v*qb[i],0)/(normA*normB);
        const angle=2*Math.acos(Math.min(1,Math.abs(cosine)));
        const travel=Math.hypot(...a.slice(0,3).map((v,i)=>b[i]-v));
        // Every interpolated point is at most half a translation plus
        // the half-interval rotation chord away from its nearer endpoint.
        const movement=travel/2+2*radius*Math.sin(angle/4);
        const lowerM=Math.min(left.distanceM,right.distanceM)-movement-.001;
        // Refine only leaves that could control the global minimum. If the
        // depth cap intervenes, retain the actual bracket achieved.
        const needsRefinement=clearanceToleranceM!==null && sampledUpperM-lowerM>clearanceToleranceM;
        if (lowerM>0 && (!needsRefinement || depth===8 || movement===0)) {
          const useLeft=left.distanceM<=right.distanceM;
          const endpoint=useLeft?left:right;
          return {kind:"clear",lowerM,fractionRange:[start,end],sample:{
            fraction:useLeft?start:end,rail:endpoint.id,distanceM:endpoint.distanceM,
          },movementAllowanceM:movement};
        }
        if (depth===8 || movement===0) return {kind:"unresolved",fractionRange:[start,end]};
        const midQ=qa.map((v,i)=>v/normA+(cosine<0?-1:1)*qb[i]/normB);
        const norm=Math.hypot(...midQ);
        const mid=[...a.slice(0,3).map((v,i)=>(v+b[i])/2),...midQ.map(v=>v/norm)];
        const middle=nearest(mid),halfway=(start+end)/2;
        sampledUpperM=Math.min(sampledUpperM,middle.distanceM);
        if (middle.distanceM<=0) return {kind:"overlap",rail:middle.id,fraction:halfway};
        const first=inspect(a,mid,left,middle,depth+1,start,halfway);
        if (first.kind==="overlap") return first;
        const second=inspect(mid,b,middle,right,depth+1,halfway,end);
        if (second.kind!=="clear") return second;
        if (first.kind!=="clear") return first;
        return first.lowerM<=second.lowerM?first:second;
      }
      let previous;
      for (const [i,closest] of endpoints.entries()) {
        const pose=poses[i];
        if (previous) {
          const result=inspect(poses[i-1],pose,previous,closest,0,0,1);
          intervals[result.kind]++;
          if (result.kind==="clear" && (intervals.minCertifiedM===null || result.lowerM<intervals.minCertifiedM)) {
            intervals.minCertifiedM=result.lowerM;
            intervals.controllingClearInterval={fromTick:i,toTick:i+1,...result};
          }
          if (result.kind!=="clear" && !intervals.firstConcern)
            intervals.firstConcern={fromTick:i,toTick:i+1,...result};
        }
        previous=closest;
        if (closest.distanceM<=0) contactTicks++;
        if (!minimum || closest.distanceM<minimum.distanceM) minimum={...closest,tick:i+1};
      }
      if (clearanceToleranceM!==null && intervals.clear>0 && intervals.clear===poses.length-1) {
        const lowerM=intervals.minCertifiedM;
        intervals.minimumClearance={lowerM,upperM:sampledUpperM,toleranceM:clearanceToleranceM,
          withinTolerance:sampledUpperM-lowerM<=clearanceToleranceM};
      }
      return {samples:poses.length,contactTicks,minimum,intervals};
    });
  } finally { world.free(); }
}
