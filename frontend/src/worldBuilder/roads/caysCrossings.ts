import surface from "../../../../avenlab-server/src/world/caysBayCrossings.json" with {type:"json"};
import type { V3 } from "../document/layoutDocument.ts";

export const caysCrossings = surface;
export type CaysLane = "inner" | "outer";

// Northbound coordinates use the same two-metre stations as the collision mesh.
export function crossingLaneAt(z:number, lane:CaysLane):V3 | undefined {
  const rows = surface.rows;
  const at = (rows[0][0]-z)/2;
  if(!Number.isFinite(at) || at<0 || at>rows.length-1)return;
  const i = Math.min(Math.floor(at), rows.length-2);
  const a=rows[i], b=rows[i+1], t=at-i;
  const column = lane==="inner" ? 1 : 3;
  function mid(k:number) {
    return ((a[k]+a[k+2])*(1-t)+(b[k]+b[k+2])*t)/2;
  }
  return [mid(column),mid(column+1),z];
}

export function crossingGuides(navd88AtZeroM:number) {
  if(!Number.isFinite(navd88AtZeroM))throw Error("A local NAVD88 tie is required");
  const dy=surface.source.navd88AtZeroM-navd88AtZeroM;
  function path(lane:CaysLane) {
    return surface.rows.map(([z]):V3=>{
      const [x,y]=crossingLaneAt(z,lane)!;
      return [x,y+dy,z];
    });
  }
  return {inner:path("inner"),outer:path("outer")};
}
