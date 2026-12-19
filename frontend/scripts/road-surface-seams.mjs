// Cross-section of one catalog road surface along local +Z. An interval
// must come from this placement's own pavement, never a nearby deck.
import { roadAsset } from "../src/worldBuilder/roads/roadCatalog.ts";

export function uncoveredSpans(faces, lateral) {
  if (!Number.isFinite(lateral)) throw Error("Invalid lateral offset");
  const spans=[];
  for (const [part,{vertices,indices}] of faces.entries()) {
    for (const [face, triangle] of indices.entries()) {
      const cuts=[];
      for (let i=0; i<3; i++) {
        const [x,,z]=vertices[triangle[i]], [u,,w]=vertices[triangle[(i+1)%3]];
        if (![x,z,u,w].every(Number.isFinite)) throw Error("Invalid surface vertex");
        if (x===u) continue;
        const t=(lateral-x)/(u-x);
        if (t>=0 && t<=1) cuts.push(z+t*(w-z));
      }
      if (cuts.length>=2 && Math.max(...cuts)>Math.min(...cuts))
        spans.push({start:Math.min(...cuts),end:Math.max(...cuts),face,part});
    }
  }
  if (!spans.length) throw Error("No surface at this offset");
  spans.sort((a,b)=>a.start-b.start);
  let frontier=spans[0];
  const gaps=[];
  for (const span of spans.slice(1)) {
    if (span.start-frontier.end>1e-9) gaps.push({
      widthM:span.start-frontier.end, station:(span.start+frontier.end)/2,
      before:[frontier.part,frontier.face],after:[span.part,span.face]
    });
    if (span.end>frontier.end) frontier=span;
  }
  return gaps;
}

export function roadSurfaceSection(object, lateral) {
  const asset=roadAsset(object.road.asset);
  if (!object.solid || !object.road.collision.surface || !asset) throw Error("Inactive road surface");
  const faces=asset.colliders.filter(c=>c.role==="surface").map(c=>({
    vertices:c.vertices.map(p=>p.map((v,i)=>v/asset.size[i]*object.size[i])), indices:c.indices
  }));
  const yaw=object.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
  const gaps=uncoveredSpans(faces,lateral).map(gap=>({
    ...gap, x:object.position[0]+c*lateral+s*gap.station,
    z:object.position[2]-s*lateral+c*gap.station
  }));
  return {faces,gaps};
}
