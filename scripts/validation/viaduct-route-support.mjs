// Offline GPS centerline survey on the saved Three Cities collision layout.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { liveDrivingMap, liveCircuit } from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import { lanePath, routePoints } from "../../frontend/src/navigation/lanes/laneRoute.ts";
import { laneDeck } from "../../frontend/src/navigation/lanes/viaductLaneSurface.ts";
import { landSurvey } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import { viaductRoadForPiece } from "../../frontend/src/worldBuilder/generation/threeCityViaductIds.ts";

const fixture = new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url);
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Match all four corners to one authored cell, then survey only its two
// inner faces. Neither a parapet nor an unrelated overlapping road counts.
export function panelSurvey(section, panel) {
  if (!section?.solid || section.terrain?.columns !== 4 || panel?.length !== 4)
    throw Error("Missing physical deck or lane binding");
  const {position,size,yaw,terrain} = section;
  const angle = yaw*Math.PI/180, c = Math.cos(angle), s = Math.sin(angle);
  for (let i=1; i+5<terrain.points.length; i+=4) {
    const points = [i,i+1,i+4,i+5].map(j=>terrain.points[j]);
    if (points.every(([x,y,z],k)=>distance(panel[k],{
      x:position[0]+x*size[0]*c+z*size[2]*s,
      y:position[1]+y*size[1],
      z:position[2]+z*size[2]*c-x*size[0]*s
    }) < 1e-6))
      return landSurvey([{...section,terrain:{...terrain,columns:2,points}}]);
  }
  throw Error("Unmatched panel on "+section.id);
}

export function surveyRoute(map, sections, path) {
  if (!path?.length) throw Error("No route");
  const lanes = path.map(i=>map.lanes[i]);
  const surveys = lanes.map(lane=>panelSurvey(sections.get(lane.road),laneDeck(lane)));
  const loop = path.length>1 && path[0]===path.at(-1);
  const points = routePoints(map,path,lanes[0].start,loop ? lanes[0].start : lanes.at(-1).end);
  let cursor=0, lengthM=0;
  const straight = {samples:0,gaps:0}, turns = {samples:0,gaps:0,otherPanels:[]};
  function trace(target,i,turn) {
    const stats = turn ? turns : straight;
    const from = lanes[i].road, to = turn ? lanes[i+1].road : from;
    while (distance(points[cursor],target) > .005) {
      const a = points[cursor++], b = points[cursor];
      if (!b) throw Error("Lost route endpoint: "+from+" to "+to);
      const length = distance(a,b);
      if (!Number.isFinite(length)) throw Error("Invalid GPS segment");
      lengthM += length;
      const steps = Math.max(2, Math.ceil(length/.25));
      for (let j=0; j<=steps; j++) {
        const t=j/steps, x=a.x+(b.x-a.x)*t, y=a.y+(b.y-a.y)*t, z=a.z+(b.z-a.z)*t;
        const heights = [surveys[i](x,z)];
        if (turn) heights.push(surveys[i+1](x,z));
        const support = heights.filter(Number.isFinite);
        const where = {from,to,segment:cursor-1,x,y,z};
        stats.samples++;
        // A multiway junction can cross a third panel. Report that
        // dependency separately, never use it to erase a binding miss.
        if (!support.length && turn) {
          const candidates = new Map();
          for (const n of lanes[i].next) {
            const lane = map.lanes[n];
            if (!laneDeck(lane) || n===path[i+1]) continue;
            const h = panelSurvey(sections.get(lane.road),laneDeck(lane))(x,z);
            if (Number.isFinite(h)) candidates.set(lane.road,h);
          }
          turns.otherPanels.push({...where,candidates:Object.fromEntries(candidates)});
        }
        if (!support.length) {
          stats.gaps++;
          stats.firstGap ??= where;
          continue;
        }
        const supportY = Math.max(...support), errorM = Math.abs(y-supportY);
        if (!stats.worst || errorM>stats.worst.errorM) stats.worst={...where,supportY,errorM};
      }
    }
  }
  for (const [i,lane] of lanes.entries()) {
    if (loop && i===lanes.length-1) break;
    trace(lane.end,i,false);
    if (i+1<lanes.length) {
      if (!lane.next.includes(path[i+1])) throw Error("Illegal GPS transition");
      trace(lanes[i+1].start,i,true);
    }
  }
  if (cursor!==points.length-1 || !Number.isFinite(lengthM) || !lengthM) throw Error("Invalid route");
  return {lanes:path.length,points:points.length,lengthM,straight,turns};
}

export function measureRoutes() {
  const bytes=readFileSync(fixture), world=JSON.parse(bytes);
  const sections=new Map(world.authored_layout.objects.filter(o=>viaductRoadForPiece(o.id)).map(o=>[o.id,o]));
  const map=liveDrivingMap(world,"");
  function crossing(sign) {
    const lane = side => map.lanes.findIndex(l=>l.road==="inner-viaduct-"+side && sign*(l.end.x-l.start.x)>0);
    const west=lane("west-approach"), east=lane("east-approach-0");
    if (west<0 || east<0) throw Error("Missing crossing approach");
    const [start,end]=sign>0 ? [west,east] : [east,west];
    return lanePath(map,{lane:start,t:0},{lane:end,t:1});
  }
  const paths={ring:liveCircuit(map)?.track?.lanes,eastbound:crossing(1),westbound:crossing(-1)};
  return {sha256:createHash("sha256").update(bytes).digest("hex"),
    routes:Object.fromEntries(Object.entries(paths).map(([name,path])=>[name,surveyRoute(map,sections,path)]))};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(measureRoutes(),null,2));
