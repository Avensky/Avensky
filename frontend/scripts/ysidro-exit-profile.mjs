// Review a local repair on the installed port approach, independently of SR-905.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";

import { detourJoins } from "./ysidro-detour-joins.mjs";
import { screenSideAlignment } from "./ysidro-side-alignment.mjs";
import { approachTransitions, portDetours, portMovement, sampleExitTrace } from "./ysidro-port-movement.mjs";
import { compoundPortBudget } from "./ysidro-compound-turn.mjs";

const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const deckId = "bi-internacional-deck-1", portId = "bi-ysidro-port-0";
const parapetId = "bi-internacional-deck-parapet--1-20";

// A necessary condition even for a straight grade with no crest or toe easing.
export function tieInBudget(departureY, tieY, runM, maxGrade) {
  assert.ok([departureY, tieY, runM, maxGrade].every(Number.isFinite) && runM > 0 && maxGrade > 0);
  const rise = Math.abs(departureY - tieY);
  const minRunM = rise / maxGrade;
  return { runM, minRunM, missingRunM: Math.max(0, minRunM - runM), requiredMeanGrade: rise / runM };
}

// Sample the first quarter metre of receiving pavement along the outgoing lane.
export function portToe(port, point, next, maxGrade) {
  const length = Math.hypot(next.x-point.x, next.z-point.z);
  assert.ok(length > 0, "coincident port stations");
  const dx = (next.x-point.x)/length, dz = (next.z-point.z)/length;
  const baselineM = Math.min(0.25, length);
  const grades = [-1.8, 0, 1.8].map(offset => {
    const x = point.x - offset*dz, z = point.z + offset*dx;
    const a = port(x,z), b = port(x+dx*baselineM,z+dz*baselineM);
    return Number.isFinite(a) && Number.isFinite(b) ? (b-a)/baselineM : null;
  });
  return { baselineM, grades, withinBudget:grades.every(g => g !== null && Math.abs(g) <= maxGrade) };
}

export async function exitProfile(root, sweepPortTies = false) {
  const git = (...args) => execFileSync("git", ["-C",root,...args], {encoding:"utf8",maxBuffer:8*1024*1024}).trim();
  const revision = git("rev-parse","HEAD"), mapBlob = git("rev-parse","HEAD:"+mapPath);
  assert.equal(git("status","--porcelain","--untracked-files=no","--","frontend/src","packages"), "", "modified target route code");
  const {objects} = JSON.parse(git("show","HEAD:"+mapPath)).authored_layout;
  const load = name => import(pathToFileURL(resolve(root,"frontend/src/navigation/lanes",name)));
  const {buildDrivingMap} = await load("drivingLanes.ts");
  const {locateLane,lanePath,routePoints} = await load("laneRoute.ts");
  const byId = id => { const o = objects.find(o=>o.id===id); assert.ok(o,id); return o; };
  const map=buildDrivingMap(objects), [x,y,z]=byId("curb-park-bin-ib-palm-3-0-0").position;
  const start=locateLane(map,{x:1536.044,z:2435.048},Math.PI/2,"road","bi-internacional-deck-0");
  const end=locateLane(map,{x,y,z}), path=lanePath(map,start,end);
  assert.ok(path && path.some((id,i)=>map.lanes[id].road===deckId && map.lanes[path[i+1]]?.road===portId));
  const targetModule = file => import(pathToFileURL(resolve(root,"frontend/src/worldBuilder",file)));
  const {bajaCorridors} = await targetModule("roads/bajaCaliforniaCorridors.ts");
  const {region} = await targetModule("generation/binationalGeo.ts");
  const section = bajaCorridors.flatMap(corridor => corridor.sections).find(s => s.id === "ysidro-port");
  assert.ok(section, "missing authored port approach");
  const movement = portMovement(map,path,byId(portId),section,region.project);
  assert.deepEqual(movement.routeEndpoints, [...movement.authoredEndpoints].reverse(), "recheck port direction");
  const detours = portDetours(map,start,end,path,deckId,portId,lanePath);
  const points=routePoints(map,path,start.point,end.point);
  const a=points[21], b=points[22];
  assert.ok(Math.hypot(a.x-1558.491,a.z-2431.256,b.x-1547.836,b.z-2422.067)<.01,"re-establish waypoint attribution");
  const at = t => ({x:a.x+(b.x-a.x)*t, z:a.z+(b.z-a.z)*t});
  const deck=landSurvey([byId(deckId)]), port=landSurvey([byId(portId)]), rail=landSurvey([byId(parapetId)]);
  function traceDeparture(lanes) {
    const i = lanes.findIndex((id,j) => map.lanes[id].road === deckId && map.lanes[lanes[j+1]]?.road !== deckId);
    if (i < 0 || i+1 === lanes.length) return null;
    const pair = lanes.slice(i,i+2), [from,to] = pair.map(id => map.lanes[id]);
    const trace = routePoints(map,pair,from.start,to.end);
    const pavement = landSurvey([byId(from.road),byId(to.road)]);
    const screen = sampleExitTrace(trace,pavement,rail);
    const witness = screen.firstUnsupported;
    const terrainAtGap = witness && objects.filter(o => o.solid && o.piece === "terrain-grid").flatMap(o => {
      const y = landSurvey([o])(witness.x,witness.z);
      return y === undefined ? [] : [{id:o.id, y, belowRouteM:witness.y-y}];
    }).sort((a,b) => b.y-a.y);
    return {pair, roads:[from.road,to.road], parapetId, ...screen, terrainAtGap};
  }
  const departuresAtDeck = {baseline:traceDeparture(path),
    withoutReversePort:detours.withoutReversePort && traceDeparture(detours.withoutReversePort.lanes)};
  // Locate the outer edge on this chord; the elevated road ends before waypoint 22.
  let lo=0, hi=1;
  assert.ok(Number.isFinite(deck(a.x,a.z)) && deck(b.x,b.z)===undefined,"unexpected deck extent");
  for(let i=0;i<40;i++) {
    const mid=(lo+hi)/2, p=at(mid);
    if(deck(p.x,p.z)===undefined) hi=mid; else lo=mid;
  }
  const edge=at(lo), deckY=deck(edge.x,edge.z), portY=port(edge.x,edge.z);
  const witness=at(.615), parapetY=rail(witness.x,witness.z);
  assert.ok(Number.isFinite(parapetY) && Number.isFinite(portY), "witness geometry changed");
  const budget=tieInBudget(deckY,port(b.x,b.z),Math.hypot(b.x-edge.x,b.z-edge.z),.115);
  // Continue only along this route's port pavement. Do not count distance on I-5.
  const lastPort = path.findLastIndex(id=>map.lanes[id].road===portId);
  const onwardId = path[lastPort+1];
  assert.equal(map.lanes[onwardId].road, "bi-i5-0-0", "recheck the port exit target");
  const receiving = approachTransitions(map,onwardId);
  const paseo = bajaCorridors.flatMap(c => c.sections).find(s => s.id === "paseo-heroes");
  assert.equal(paseo?.from, "centro", "recheck the Paseo survey anchor");
  const centro = region.project(...paseo.points[0]);
  const starts = map.lanes.flatMap((lane,id) => {
    const node = map.junctions[lane.to];
    return lane.road === "bi-paseo-heroes-0" && Math.hypot(node.x-centro.x,node.z-centro.z) <= .02 ? [id] : [];
  });
  assert.ok(starts.length, "no inbound Paseo lane at Centro");
  const routes = starts.flatMap(startId => receiving.map(({lane:endId}) => {
    const route = lanePath(map,{lane:startId,t:.5},{lane:endId,t:.5});
    const roads = route?.map(id => map.lanes[id].road);
    return {startId,endId, roads:roads?.filter((road,i) => road !== roads[i-1]) ?? null};
  }));
  const paseoApproach = {fixture:"paseo-centro-to-ysidro-northbound", receiving, routes};
  const portEnd = map.lanes[path[lastPort]].end;
  const lastPoint = points.findIndex(p=>p===portEnd);
  assert.ok(lastPoint>=22,"port lane end missing from the route");
  let runM=budget.runM, last=b;
  const downstream=[];
  for(let i=22;i<=lastPoint;i++) {
    const p=points[i], tieY=port(p.x,p.z);
    runM+=Math.hypot(p.x-last.x,p.z-last.z);
    downstream.push({waypoint:i,...tieInBudget(deckY,tieY,runM,.115)});
    last=p;
  }
  // The final port waypoint has no outgoing port segment on this route.
  const toes = downstream.slice(0,-1).map(({waypoint}) => ({
    waypoint, ...portToe(port,points[waypoint],points[waypoint+1],.115)
  }));
  const bestTie=downstream.reduce((a,b)=>a.requiredMeanGrade<b.requiredMeanGrade?a:b);
  // Start on the port side of the existing turn. Use the last deck sample on
  // each track to give these plans the most generous available descent length.
  const sideDeck = landSurvey([byId("bi-internacional-deck-0"),byId(deckId)]);
  const handles = [8,16,24,32,40,48];
  const sideAlignments = handles.flatMap(departure => handles.map(arrival =>
    screenSideAlignment(points,sideDeck,port,departure,arrival)));
  const arrivals = sweepPortTies ? toes.filter(toe => toe.withinBudget).map(toe => toe.waypoint) : [47];
  const departures = sweepPortTies ? Array.from({length:21}, (_, i) => i+1) : [17,18,19,20,21];
  const compound = arrivals.flatMap(arrival => departures.map(
    departure => compoundPortBudget(points,sideDeck,port,departure,arrival)));
  const otayJoins = detours.withoutReversePort && detourJoins(map, detours.withoutReversePort.lanes, byId, routePoints);
  return {revision,mapBlob,movement,detours,otayJoins,departuresAtDeck,paseoApproach,compound,sideAlignments,portToes:toes,bestPortWaypoint:bestTie,lastPortWaypoint:downstream.at(-1),fixture:"internacional-ysidro-exit-21-22",waypoints:[a,b],
    witness:{...witness,parapet:parapetId,parapetY,deckY:deck(witness.x,witness.z),portY:port(witness.x,witness.z)},
    edge:{...edge,fraction:lo,deckY,portY,dropWithoutParapetM:deckY-portY},
    waypoint22:{portY:port(b.x,b.z),gradeLimit:.115,...budget}};
}
if(import.meta.main) {
  assert.ok(process.argv[2],"supply the isolated World Core source checkout");
  console.log(JSON.stringify(await exitProfile(resolve(process.argv[2]), process.argv.includes("--sweep-port-ties")),null,2));
}
