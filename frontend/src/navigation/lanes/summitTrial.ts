import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import { excavationRun } from "../../worldBuilder/generation/excavationProfile.ts";
import type { CircuitTiming } from "./viaductLap.ts";

/** Fixed-world objects are already shifted into multiplayer coordinates by liveDrivingMap. */
export function summitTiming(objects: readonly LayoutObject[], unavailable: ReadonlySet<string>): CircuitTiming | null {
  const roads = objects.filter(o => /^sd-summit-road-\d+$/.test(o.id))
    .sort((a,b) => Number(a.id.split("-").at(-1))-Number(b.id.split("-").at(-1)));
  if (roads.length<4) return null;
  const frames: CircuitTiming["frames"] = [], stations: number[] = [];
  const distance = (a:V3,b:V3) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  let previous: V3 | undefined;
  for (const [i,road] of roads.entries()) {
    if (unavailable.has(road.id) || road.id!=="sd-summit-road-"+i || !road.solid || road.piece!=="excavated-road") return null;
    const run=excavationRun(road);
    if (!run || (previous && distance(previous,run.a)>.2)) return null;
    for (const p of (previous?[run.b]:[run.a,run.b])) {
      const width=run.width, point={x:p[0],y:p[1],z:p[2]};
      stations.push(previous ? stations.at(-1)!+distance(p,previous) : 0);
      frames.push({point,width});previous=p;
    }
  }
  // A missing tail is still a continuous list of IDs. Confirm it actually reaches the Shores junction.
  const exit=objects.find(o=>o.id==="sd-torrey-road-0");
  const shores=exit && excavationRun(exit);
  if (!shores || distance(previous!,shores.a)>.2 || frames[0].point.y-frames.at(-1)!.point.y<10) return null;
  const gates=[1,Math.floor(frames.length/3),Math.floor(frames.length*2/3),frames.length-2].map(i=>{
    const p=frames[i].point,q=frames[i+1].point;
    return {point:p,yaw:Math.atan2(q.x-p.x,q.z-p.z),station:stations[i]};
  });
  return {kind:"point-to-point",frames,stations,gates,length:stations.at(-1)!};
}
