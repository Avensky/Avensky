import type { V3 } from "../../document/layoutDocument.ts";

type Witness = {stationM:number; segment:number; point:V3; marginM:number; aheadOfMidpointM:number};

/** Evaluate centerline pavement breakpoints under sampled poses, in travel order.
 * A straight wheelbase may span more than one collinear survey segment.
 */
export function centerlineCrestReview(path:readonly V3[], cuts:readonly (readonly V3[])[],
    probe:{wheelbaseM:number; clearanceM:number}) {
  const events: {stationM:number; point:V3}[] = [];
  let segmentBase = 0;
  for (const [i,points] of cuts.entries()) {
    const a = path[i], b = path[i+1];
    for (const point of points) {
      events.push({stationM:segmentBase+Math.hypot(point[0]-a[0],point[2]-a[2]),point});
    }
    segmentBase += Math.hypot(b[0]-a[0],b[2]-a[2]);
  }
  let first = 0, worst:Witness | null = null;
  function measure(stationM:number, segment:number, [rl,rr,fl,fr]:readonly number[]) {
    const rearM = stationM-probe.wheelbaseM/2, frontM = stationM+probe.wheelbaseM/2;
    while (first<events.length && events[first].stationM<rearM) first++;
    for (let j=first; j<events.length && events[j].stationM<=frontM; j++) {
      const {stationM:crestM,point} = events[j], t = (crestM-rearM)/probe.wheelbaseM;
      // Along the chassis centerline, interpolate between the axle means.
      // Use the same upper diagonal support as the transverse midpoint check.
      const upper = ((1-t)*(rl+rr)+t*(fl+fr)+Math.min(t,1-t)*Math.abs((rr-rl)-(fr-fl)))/2;
      const marginM = upper+probe.clearanceM-point[1];
      if (!worst || marginM<worst.marginM) worst={stationM,segment,point,marginM,aheadOfMidpointM:crestM-stationM};
    }
  }
  return {measure,worst:():Witness | null => worst};
}
