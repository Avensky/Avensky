import type { V3 } from "../document/layoutDocument.ts";
import { coastHeight } from "../../world/regionalRelief.ts";
import trace from "./coronadoTrace.json" with {type:"json"};
import { islandBoundDeck } from "./registeredStreets.ts";
import { estimateStrandGrade } from "./strandGrade.ts";
import { buildStreetCorridor } from "./streetCorridor.ts";

type Approach="northbound"|"southbound";

// Tie land estimates to deck and Strand grade pins over distance.
// A roadway over water must never be fitted to the seabed.
function land(points:number[][], start?:number, end?:number):V3[] {
  const d=[0];
  for (let i=1;i<points.length;i++) d.push(d[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  const h=points.map(([x,z])=>coastHeight(x,z)+.045);
  const ease=(m:number)=>Math.max(0,1-m/350)**2;
  return points.map(([x,z],i)=>[x,h[i]+((start??h[0])-h[0])*ease(d[i])+
    ((end??h.at(-1)!)-h.at(-1)!)*ease(d.at(-1)!-d[i]),z]);
}

// Sparse estimates of the ramp crest and island grade breaks, fitted to
// the installed world. Keep the missing south ramp and Orange span open.
function fitted(points:number[][], grades:[number,number][]) {
  const guide=points.map(([x,z],i):V3=>[x,i===0?grades[0][1]:grades.at(-1)![1],z]);
  return {guide,grades};
}

export function buildCoronadoCorridor(approach:Approach) {
  if (approach!=="northbound" && approach!=="southbound") throw Error("Select the I-5 approach.");
  const grade=estimateStrandGrade();
  if (!grade.qa.continuous) throw Error("Review the protected Silver Strand gap before joining this route.");
  // Distances run south from Orange. Use broad fitted grade changes on
  // the low coast, retaining the relief model through the unverified Cays
  // crossing. The protected interval still requires a deck inspection.
  const coast:[number,number][]=[
    [0,1.4],[500,1.8],[1300,1.7],[2000,1.4],[3300,1],[3700,1.3],
    [4150,2.8],[4400,2.3],[4800,2.3],[5150,1.1],[5700,1.6],
    [6200,3.8],[6500,3.7],[6800,3],
  ];
  const strand=grade.stations.slice().reverse().map(({x,y,z,distanceM}):V3=>{
    const at=grade.qa.lengthM-distanceM;
    if (at>6950 && at<7300) coast.push([at,y]);
    return [x,y,z];
  });
  coast.push([7450,2.5],[7650,1.8],[8400,1.4],[8850,1.7],[9150,2.5],
    [9500,2.4],[9900,1.5],[10400,2.5],[10800,2.3],[11250,1.4],[grade.qa.lengthM,5.5]);
  strand[0][1]=coast[0][1];
  strand.at(-1)![1]=coast.at(-1)![1];
  const deck=islandBoundDeck(trace.bridge);
  const ramp=approach==="northbound"
    ? fitted(trace.northbound,[[0,15.5],[.21,17.6],[.45,26],[.56,27.9],[.66,27.9],[.92,24],[1,deck[0][1]]])
    : {guide:land(trace.southbound,undefined,deck[0][1])};
  const result=buildStreetCorridor([
    {name:approach==="northbound"?"I-5 North exit":"I-5 South exit", profile:"singleExit",
      ...ramp, lane:0},
    {name:"Coronado Bridge", profile:"coronado", reverse:true, guide:deck, lane:0},
    {name:"Fourth Street landing",profile:"oneWayArterial",lane:0,
      ...fitted(trace.landing,[[0,deck.at(-1)![1]],[.23,7],[.34,5],[.45,4.4],[1,3.7]])},
    {name:"Pomona Avenue",profile:"oneWayArterial",lane:0,
      ...fitted(trace.pomona,[[0,3.7],[.35,3.7],[.8,5],[1,6.7]])},
    {name:"Third Street",profile:"oneWayArterial",lane:0,
      ...fitted(trace.third,[[0,6.7],[.13,7.2],[1,6.2]])},
    {name:"Orange Avenue",profile:"avenue",guide:land(trace.orange,6.2,strand[0][1]),lane:0},
    {name:"Silver Strand",profile:"strand",guide:strand,lane:0,grades:coast.map(([m,y])=>[m/grade.qa.lengthM,y])},
  ]);
  const [exit,bridge,landing,,,orange,silver]=result.sections;
  const hold=(name:string,[x,,z]:V3)=>({name,x,z});
  const holds=[
    hold(approach==="northbound"?"Verify ramp lanes and elevation":"Resolve missing ramp pavement and verify lanes",exit.guide[0]),
    hold("Fit the remaining deck gaps and reversible divider",bridge.guide[Math.floor(bridge.guide.length/2)]),
    hold("Fit the landing and Pomona lane transitions",landing.guide.at(-1)!),
    hold("Confirm the left turn from Third",orange.guide[0]),
    hold("Orange Avenue lacks about 1.7 km of pavement",orange.guide[Math.floor(orange.guide.length/2)]),
    hold("Check Strand alignment and the Cays crossing",silver.guide.reduce((p,q)=>Math.abs(q[2]-10108)<Math.abs(p[2]-10108)?q:p)),
  ];
  return {approach,...result,holds};
}
