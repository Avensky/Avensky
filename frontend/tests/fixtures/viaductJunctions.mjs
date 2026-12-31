// Compare directed road pairs before and after removing another
// exit at the same junction. Lane indexes can change across graph rebuilds.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";
import { probeTurn } from "./viaductClosure.mjs";
import { liveDrivingMap } from "../../src/navigation/lanes/liveDrivingMap.ts";
import { laneDeck } from "../../src/navigation/lanes/viaductLaneSurface.ts";
import { laneTurn } from "../../src/navigation/lanes/drivingLanes.ts";
import world from "../../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with {type:"json"};

function movements(map) {
  const result=new Map();
  for (const a of map.lanes) {
    if (!laneDeck(a)) continue;
    const exits=new Set(a.next.map(n=>map.lanes[n]).filter(laneDeck).map(l=>l.road));
    for (const n of a.next) {
      const b=map.lanes[n];
      if (!laneDeck(b) || a.road===b.road) continue;
      const points=[a.end,...laneTurn(a,b)];
      const key=JSON.stringify([a.road,b.road,points]);
      if (result.has(key)) throw Error("Ambiguous movement "+key);
      const others=[...exits].filter(id=>id!==a.road && id!==b.road);
      result.set(key,{from:a.road,to:b.road,points,others});
    }
  }
  return result;
}

// The three tracks use identical horizontal station cells. Intersect
// sorted runs without joining across an isolated supported cell.
export function simultaneousGaps(tracks) {
  const indices=tracks.map(()=>0), spans=[];
  while (tracks.length) {
    const current=tracks.map((track,i)=>track.gaps[indices[i]]);
    if (current.some(g=>!g)) break;
    const startM=Math.max(...current.map(g=>g.startM));
    const endM=Math.min(...current.map(g=>g.endM));
    if (endM>startM) spans.push({startM,endM,lengthM:endM-startM});
    current.forEach((g,i)=>{ if (g.endM===endM) indices[i]++; });
  }
  return spans;
}

export async function scanJunctions() {
  await RAPIER.init();
  const initial=movements(liveDrivingMap(world,""));
  const closures=new Map(), open=makeWorld(world.authored_layout);
  let openSamples=0;
  try {
    for (const [key,{others,points}] of initial) {
      if (!others.length) continue;
      for (const track of probeTurn(open,points)) {
        openSamples+=track.samples;
        if (!track.samples || track.misses) throw Error("Invalid open baseline "+JSON.stringify(track));
      }
      for (const id of others) {
        if (!closures.has(id)) closures.set(id,[]);
        closures.get(id).push(key);
      }
    }
  } finally {
    open.free();
  }
  const results=[];
  for (const [removed,keys] of closures) {
    const map=liveDrivingMap(world,removed);
    if (map.lanes.some(l=>l.road===removed)) throw Error("Closure ignored: "+removed);
    const remaining=movements(map);
    const physics=makeWorld({...world.authored_layout,
      objects:world.authored_layout.objects.filter(o=>o.id!==removed)});
    // Removing a branch can move a trim point. Probe every current turn
    // for the affected pairs, including newly generated polylines.
    const pair=({from,to})=>JSON.stringify([from,to]);
    const pairs=new Set(keys.map(key=>pair(initial.get(key))));
    const row={removed,candidates:keys.length,retained:0,regenerated:0,samples:0,misses:0,affected:[]};
    try {
      for (const [key,movement] of remaining) {
        if (!pairs.has(pair(movement))) continue;
        const unchanged=keys.includes(key);
        if (unchanged) row.retained++;
        else row.regenerated++;
        const {from,to,points}=movement;
        const tracks=probeTurn(physics,points);
        for (const track of tracks) {
          if (!track.samples || track.owners[removed]) throw Error("Invalid probe after "+removed);
          row.samples+=track.samples;
          row.misses+=track.misses;
        }
        if (tracks.some(t=>t.misses)) row.affected.push({from,to,unchanged,start:points[0],end:points.at(-1),
          misses:tracks.map(t=>t.misses),
          simultaneous:simultaneousGaps(tracks),
          gaps:tracks.flatMap(t=>t.gaps.map(g=>({offset:t.offset,...g}))),
          firstMiss:tracks.find(t=>t.misses).firstMiss});
      }
      const reopened=movements(liveDrivingMap(world,""));
      if (reopened.size!==initial.size || [...initial.keys()].some(k=>!reopened.has(k)))
        throw Error("GPS movements changed after reopening "+removed);
      results.push(row);
    } finally {
      physics.free();
    }
  }
  return {openSamples,results};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const report=await scanJunctions();
  const cwd=new URL("../../../",import.meta.url);
  const file=new URL("avenlab-server/src/assets/blocks/american_three_cities_colliders.json",cwd);
  const revision=execFileSync("git",["rev-parse","HEAD"],{cwd,encoding:"utf8"}).trim();
  const sha256=createHash("sha256").update(readFileSync(file)).digest("hex");
  console.log(JSON.stringify({revision,sha256,...report},null,2));
  if (!report.openSamples || (process.argv.includes("--strict") && report.results.some(r=>r.misses)))
    process.exitCode=1;
}
