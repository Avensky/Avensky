// Synthetic local routing comparison. A supported GPS chord is not turn permission.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { binationalRoads } from "../src/worldBuilder/roads/binationalRoads.ts";
import { buildDrivingMap, distance, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { apronTrial, supportedProjections } from "./905-apron-trial.mjs";

const ramp="bi-i5-905-ramp-0", west="bi-sr905-west-0";
const arms=["bi-i5-0-1","bi-i5-1-0",west,"bi-sr905-0"];

// Rebind indices on every map. Match junction identity, never XZ proximity.
function junctionLanes(map) {
  const {lanes}=map;
  const ramps=lanes.filter(l=>l.mode==="road" && l.road===ramp);
  if (ramps.length!==2 || ramps[0].from===ramps[0].to ||
      ramps[0].from!==ramps[1].to || ramps[0].to!==ramps[1].from)
    throw Error("Expected opposing connector lanes");
  const nodes=new Set(ramps.map(l=>l.from));
  const pick=(road,end)=>{
    const matches=lanes.flatMap((l,i)=>l.mode==="road" && l.road===road && nodes.has(l[end]) ? [i] : []);
    if (matches.length!==1) throw Error("Missing or ambiguous arm "+road);
    return matches[0];
  };
  const entries=arms.map(road=>({road,incoming:pick(road,"to"),outgoing:pick(road,"from")}));
  const [a,b,c,d]=entries.map(({incoming,outgoing})=>{
    if (lanes[incoming].to!==lanes[outgoing].from) throw Error("Split arm junction");
    return lanes[incoming].to;
  });
  if (a!==b || c!==d || a===c) throw Error("Unexpected junction binding");
  return {entries,local:new Set([...ramps,...entries.flatMap(e=>[lanes[e.incoming],lanes[e.outgoing]])])};
}

export function bindLocalTurns(map,trial) {
  if (!supportedProjections(trial)) throw Error("Missing static support");
  const {entries,local}=junctionLanes(map);
  const turns=new Map();
  for (const {roads,owners,sourcePath,headingChangeDeg} of trial.projections) {
    const expected=[...new Set(roads.map(id=>id===ramp ? west : id))];
    const key=roads.join();
    const pairs=[];
    for (const a of local) for (const i of a.next) {
      const b=map.lanes[i];
      if (local.has(b) && a.road===roads[0] && b.road===roads[1] && a.to===b.from) pairs.push([a,b]);
    }
    if (roads.length!==2 || pairs.length!==1 || owners.join()!==expected.join() || turns.has(key) ||
        (owners.length===1 && !(headingChangeDeg>179)))
      throw Error("Stale turn or collider binding");
    const [a,b]=pairs[0], path=[a.start,a.end,...laneTurn(a,b),b.end];
    if (sourcePath?.length!==path.length || path.some((point,i)=>!(distance(point,sourcePath[i])<=1e-5)))
      throw Error("Stale GPS plan or level");
    turns.set(key,owners);
  }
  function allowed(a,b,closed,restrict) {
    if (!local.has(a) || !local.has(b) || a.to!==b.from) return false;
    const owners=turns.get([a.road,b.road].join());
    if (!owners || [a.road,b.road,...owners].some(id=>closed.has(id))) return false;
    // Exclude only the two observed near-reversals on the shared ribbon.
    return !restrict || owners.length!==1;
  }
  return {entries,allowed};
}

export function localRoutes(map,trial,closed=new Set()) {
  const {entries,allowed}=bindLocalTurns(map,trial);
  function search(start,end,restrict) {
    const path=lanePath(map,{lane:start,t:0},{lane:end,t:1},(a,b)=>allowed(a,b,closed,restrict));
    return path?.map(i=>map.lanes[i].road) ?? null;
  }
  const routes=[];
  for (const from of entries) for (const to of entries) {
    if (from===to) continue;
    routes.push({from:from.road,to:to.road,
      baseline:search(from.incoming,to.outgoing,false),
      filtered:search(from.incoming,to.outgoing,true)});
  }
  return routes;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const built=binationalRoads(), map=buildDrivingMap(built.objects);
  const {trials}=await apronTrial(built);
  const alternatives=trials.filter(t=>t.fraction===.52).map(trial=>({
    keepWest:trial.keepWest,routes:localRoutes(map,trial),
    rampClosed:localRoutes(map,trial,new Set([ramp])),
    sharedColliderClosed:localRoutes(map,trial,new Set([west])),
  }));
  console.log(JSON.stringify({basis:"synthetic_local_turn_exclusions",alternatives},null,2));
}
