import { lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { projectOpenRampTurn, projectRampArm, projectRampFork, reviewRampJoin, reviewRampRun } from "./ramp-end-seam.mjs";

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

// Yield targets are lane indices in this specific map. Resolve the
// through road again, and expose only stable IDs in the review.
function forkPriority(map, entering, stemIndex, throughId, closed) {
  const targets = entering.yieldTo ?? [];
  const expected = throughId && !closed.has(throughId)
    ? map.lanes.flatMap((l,i)=>l.mode==="road" && l.road===throughId ? [i] : [])
    : [];
  if (!Array.isArray(targets) || expected.length>1 || targets.length!==expected.length ||
      expected.some((id,i)=>id!==targets[i]))
    throw Error("Stale or ambiguous fork priority");
  if (!expected.length) return [];
  const through = map.lanes[expected[0]];
  if (through.to!==entering.to || !through.next.includes(stemIndex) || through.yieldTo?.length)
    throw Error("Disconnected through priority");
  return [through.road];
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
  const yieldTo = forkPriority(map,a,path[index+1],merge && link.taperBeside,request.closed);
  const onApron = path => reviewRampRun([mouth.pavement],projectRampFork(mouth.pavement,path));
  const fork = onApron([a.end,...laneTurn(a,b)]);
  // In this single-lane trial each authored link chord owns one lane.
  // A stale same-road exit can bypass several chords without leaving the
  // permitted road IDs, even when both end turns are still correct.
  const lanes = path.map(i=>map.lanes[i]);
  if (lanes.length!==link.path.length+1 ||
      lanes.some((lane,i)=>i>0 && lanes[i-1].to!==lane.from))
    throw Error("Incomplete ramp lane sequence");

  // Keep the wide-end turn distinct. Only that run can use two owners.
  // On the apron check every trimmed endpoint before reprojection so
  // projecting a stale interior lane cannot hide a jump between levels.
  const apronPath = merge ? path.slice(1) : path.slice(0,-1);
  const height = landSurvey([mouth.pavement]);
  for (const i of apronPath) {
    const lane = map.lanes[i];
    for (const p of [lane.start,lane.end]) {
      if (!(Math.abs(p.y-height(p.x,p.z))<=1e-5))
        throw Error("Ramp lane endpoint outside its apron or level");
    }
  }
  const raw = routePoints(map,apronPath,map.lanes[apronPath[0]].start,map.lanes[apronPath.at(-1)].end);
  const apronRun = onApron(raw);
  const terminal = merge ? lanes[0] : lanes.at(-1);
  const armRun = reviewRampRun([arm],projectRampArm(arm,terminal));
  const runs = merge ? [armRun,turn,apronRun] : [apronRun,turn,armRun];
  const owners = merge ? [arm,mouth.pavement] : [mouth.pavement,arm];
  const joins = owners.map((owner,i)=>reviewRampJoin(owner,runs[i],runs[i+1]));
  return {turn,fork,roads,lanes:path.length,runs,joins,yieldTo};
}
