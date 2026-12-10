import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { projectOpenRampTurn, projectRampFork } from "./ramp-end-seam.mjs";

// A closure can renumber every following lane. Resolve the directed pair
// anew on the supplied driving map and require exactly one legal exit.
export function projectMappedRampTurn(mouths, request, map) {
  let turn;
  for (const lane of map.lanes) {
    if (lane.road !== request.from || lane.mode !== "road") continue;
    for (const index of lane.next) {
      const next = map.lanes[index];
      if (next?.road !== request.to || next.mode !== "road") continue;
      if (turn) throw Error("Ambiguous GPS ramp turn");
      turn = [lane, next];
    }
  }
  if (!turn) throw Error("Unavailable GPS ramp turn");
  const path = [turn[0].end, ...laneTurn(...turn)];
  return projectOpenRampTurn(mouths,request,path);
}

// A valid wide-end arc says nothing about the shared stem. Limit this
// local passage to its three specific roads, even if a detour exists.
export function reviewRampPassage(mouths, request, map) {
  const turn = projectMappedRampTurn(mouths,request,map);
  const mouth = mouths.find(m=>turn.colliderIds.includes(m.pavement.id));
  const {link,arm} = mouth.continuations.find(c=>turn.colliderIds.includes(c.arm.id));
  const common = mouth.common;
  const merge = request.from === arm.id;
  if (!common || common.direction!=="one_way" || common.fromLevel!==request.level ||
      common.toLevel!==request.level || (merge ? link.to!==common.from : common.to!==link.from))
    throw Error("Unbound common ramp stem");
  const roads = [common.id,link.id,arm.id];
  if (merge) roads.reverse();
  if (new Set(roads).size!==3 || request.closed.has(common.id)) throw Error("Unavailable ramp stem");
  const endpoint = (road,t) => {
    const matches = map.lanes.flatMap((l,i)=>l.road===road && l.mode==="road" ? [i] : []);
    if (matches.length!==1) throw Error("Expected a single terminal lane on "+road);
    return {lane:matches[0],t};
  };
  const path = lanePath(map,endpoint(roads[0],0),endpoint(roads[2],1),(a,b)=>{
    const i = roads.indexOf(a.road), j = roads.indexOf(b.road);
    return a.mode==="road" && b.mode==="road" && i>=0 && (j===i || j===i+1);
  });
  if (!path) throw Error("Disconnected ramp passage");
  // Select the fork on this actual directed path. A different branch
  // can share the same stem and still have a different steering arc.
  const index = merge ? path.length-2 : 0;
  const a = map.lanes[path[index]], b = map.lanes[path[index+1]];
  if (a.road!==(merge ? link.id : common.id) || b.road!==(merge ? common.id : link.id))
    throw Error("Unbound GPS fork");
  const points = projectRampFork(mouth.pavement,[a.end,...laneTurn(a,b)]);
  const fork = {points,colliderIds:[mouth.pavement.id]};
  return {turn,fork,roads,lanes:path.length};
}
