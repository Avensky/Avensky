import { oldPalmSeventh, shorePlan, shoreSegments } from "./palmShore.ts";
import { strandStops } from "./strandJunctions.ts";
import { palmNinth } from "./streetSection.ts";
import { palmFork } from "./palmFork.ts";
import {saturnQueue,saturnSouth} from "./saturnApproach.ts";
import {outerJunction} from "./splitRampIntersection.ts";
import { coronadoCenter, coronadoLanes } from "./centerTurnLane.ts";
import { coronadoExit, coronadoNorthExit } from "./exitApproach.ts";
import trace from "./palmGridTrace.json" with {type:"json"};
import { gridCrossings, southAxis } from "./palmGridLinks.ts";
import { keepsPalmMedian } from "./palmAccess.ts";
import { streetFlow, streetSection, type DirectedLanes } from "./streetSection.ts";

type Counts=DirectedLanes & {center:boolean};
export type GridEdit=Counts & {verified:boolean};
type Kind="arterial"|"connector"|"local"|"ramp"|"freeway"|"fork";
export type GridSegment={
  shore?:boolean;
  fieldCheck?:string;
  id:string; street:string; from:string; to:string; points:number[][];
  kind:Kind; installed:boolean; group:string; lanes:Counts|null;
  approach?:typeof coronadoExit;
  queue?:typeof saturnQueue;
  splitRamp?:typeof outerJunction;
  stopLines?:Record<"westbound"|"eastbound"|"northbound"|"southbound",number>;
  bikes?:boolean;
  palmAccess?:"right-in-out";
  raisedMedian?:boolean;
  source:"photo"|"mapped"|"estimate"|"inherited"|"verified"|"selected";
};
const pair=(n:number,center=false):Counts=>({forward:n,backward:n,center});
const key=(s:string)=>s.toLowerCase().replaceAll(/[^a-z0-9]+/g,"-");
const same=(a:number[],b:number[])=>a[0]===b[0] && a[1]===b[1];

function slice(points:number[][],start:number[],end:number[]) {
  const i=points.findIndex(p=>same(p,start)),j=points.findIndex(p=>same(p,end));
  if(i<0 || j<=i)throw Error("Check ordered road junctions.");
  return points.slice(i,j+1);
}

// TIGER supplies topology, not counts, grades or turn permissions. Use one
// representative carriageway for dual roads. Only split at named nodes.
function survey() {
  const list:GridSegment[]=[];
  function add(id:string,street:string,from:string,to:string,points:number[][],kind:Kind,
      installed:boolean,lanes:Counts|null,group=id,source:GridSegment["source"]="mapped") {
    list.push({id,street,from,to,points,kind,installed,lanes,group,source});
  }
  const crossings=gridCrossings();
  const north=trace.saturnNorth.slice(7);
  add("saturn-plaza-palm","Saturn Blvd","Southland Plaza","Palm",north,"connector",true,pair(2),"saturn-plaza-palm","photo");
  list[list.length-1].queue=saturnQueue;
  for(const {name,guide,palm,donax,south} of crossings) {
    const saturn=name==="Saturn", ninth=name==="9th";
    const street=name+(saturn?" Blvd":name==="Thermal"?" Ave":" St");
    const kind=saturn || ninth || name==="13th" || name==="Thermal"?"connector":"local";
    const counts=pair(1,saturn || ninth);
    const group=key(name)+"-south", source=kind==="connector"?"mapped":"estimate";
    add(key(name)+"-palm-donax",street,"Palm","Donax",slice(guide,saturn?north.at(-1)!:palm,donax),kind,true,saturn?pair(2):counts,group,saturn?"photo":source);
    if(saturn) list[list.length-1].queue=saturnSouth;
    if(keepsPalmMedian(name))list.at(-1)!.palmAccess="right-in-out";
    if(south) {
      const dest=south[0]>=trace.coronadoWest.at(-1)![0]?"Coronado":"IB Blvd";
      add(key(name)+"-donax-"+key(dest),street,"Donax",dest,slice(guide,donax,south),kind,true,counts,group,source);
    } else {
      add(key(name)+"-partial",street,"Donax",name==="16th"?"Elm":"Elder",
        slice(guide,donax,guide.at(-1)!),"local",false,null,group,"estimate");
    }
  }
  // Keep north connections distinct from the southern segment groups:
  // adjusting a count south of Palm cannot grant an extra turning lane.
  add("saturn-boundary-plaza","Saturn Blvd","Boundary","Southland Plaza",trace.saturnNorth.slice(0,8),
    "connector",true,pair(1),"saturn-north","estimate");
  const locals=[
    ["13th St","North end","Palm",trace.street13North],
    ["Florence St","North end","Palm",trace.florenceNorth],
    ["Cypress Ave","Florence","13th",trace.cypress.slice(2)],
    ["Calla Ave","Florence","13th",trace.calla.slice(2)],
    ["Carol St","Thermal","Saturn",trace.carol],
    ["Doris St","Alice","Saturn",trace.doris],
    ["15th St","North end","Palm",trace.street15North],
    ["16th St","North end","Palm",trace.street16North],
    ["Thermal Ave","Canal","Palm",trace.thermalNorth],
    ["Alice St","Doris","Palm",trace.alice],
    ["Betty St","Doris","Palm",trace.betty],
    ["Claire St","Doris","Palm",trace.claire],
  ] as const;
  for(const [street,from,to,points] of locals) {
    const id=key(street)+"-north";
    add(id,street,from,to,points,"local",true,pair(1),id,"estimate");
    if(to==="Palm" && points!==trace.street13North && points!==trace.florenceNorth)
      list.at(-1)!.palmAccess="right-in-out";
  }
  const east=trace.palmEast.slice().reverse();
  const palmExit=east.find(p=>p[0]===6926.09)!;
  add("palm-hollister","Palm Ave","Hollister","I-5 North",trace.palmToHollister.slice().reverse(),"arterial",true,pair(2),"palm-east");
  add("palm-deck","Palm Ave","I-5 North","I-5 South",slice(east,east[0],palmExit),"arterial",true,pair(2),"palm-east");
  add("palm-ramps","Palm Ave","I-5 South","Saturn",slice(east,palmExit,crossings.at(-1)!.palm),"arterial",true,{forward:3,backward:2,center:false},"palm-ramps","estimate");
  for(const [i,a] of crossings.slice(0,-1).entries()) {
    const b=crossings[i+1];
    add("palm-"+key(b.name),"Palm Ave",b.name,a.name,slice(east,b.palm,a.palm),"arterial",true,pair(3),"palm-west");
    if(keepsPalmMedian(a.name) || keepsPalmMedian(b.name))list.at(-1)!.raisedMedian=true;
    add("donax-"+key(a.name),"Donax Ave",a.name,b.name,slice(trace.donaxEast,a.donax,b.donax),"connector",true,pair(1),"donax");
  }
  const boundary=trace.coronadoWest.at(-1)!;
  const terminal=trace.exitCoronadoSB.at(-1)!;
  const end=[terminal[0]-10, terminal[1]];
  const band=coronadoCenter();
  const nodes=[
    {name:"Outer Rd",p:trace.exitCoronadoNB.at(-1)!},
    {name:"I-5 South",p:terminal},
    ...band.sites.map(({name,x,z})=>({name,p:[x,z]})),
    ...crossings.filter(c=>c.south).map(c=>({name:c.name,p:c.south})),
    {name:"City line",p:boundary},
  ].sort((a,b)=>b.p[0]-a.p[0]);
  for(let i=1;i<nodes.length;i++) {
    const a=nodes[i-1], b=nodes[i], isIB=a.p[0]<=boundary[0];
    const points=slice(southAxis,a.p,b.p);
    if(a.p===terminal) {
      // Only through lanes cross the box. Keep the counts at its four
      // stop lines separate, including the inbound-only freeway ramp.
      add("terminal","Coronado Ave","I-5 South","West approach",[terminal,end],"arterial",true,pair(2),"terminal","photo");
      list.at(-1)!.stopLines={
        westbound:coronadoLanes.forward+1,eastbound:coronadoLanes.backward+1,
        northbound:2,southbound:coronadoExit.turns.length,
      };
      points.splice(0,points.findIndex(p=>p[0]<end[0]),end);
    }
    const shared=b.p[0]>=trace.saturn.at(-1)![0] && a.p[0]<=terminal[0];
    add("south-"+key(a.name),isIB?"Imperial Beach Blvd":"Coronado Ave",a.p===terminal?"West approach":a.name,b.name,
      points,"arterial",true,shared?{...coronadoLanes}:pair(isIB?1:2),
      shared?"coronado-access":i===1?"interchange":isIB?"ib-west":"coronado",shared||i===1?"photo":"estimate");
    if(a.p[0]<=trace.saturn.at(-1)![0])list.at(-1)!.shore=true;
    if(shared||i===1)list.at(-1)!.bikes=true;
  }
  add("outer","Hollister / Outer Rd","Palm","Coronado",trace.hollisterOuter,"connector",true,pair(1),"outer","estimate");
  list.at(-1)!.splitRamp=outerJunction;
  for(const [r,street] of [["Palm","Palm"],["Coronado","Coronado"]] as const) {
    for(const dir of ["NB","SB"] as const) {
      const id=`exit${r}${dir}` as const;
      if(r==="Coronado") {
        const south=dir==="SB", approach=south?coronadoExit:coronadoNorthExit;
        add(id,"I-5 exits","I-5 "+dir,street,trace[id],"ramp",true,
          {forward:approach.entryLanes,backward:0,center:false},id,south?"photo":"estimate");
        list.at(-1)!.approach=approach;
      } else add(id,"I-5 exits","I-5 "+dir,street,trace[id],"ramp",true,null,id,"estimate");
    }
  }
  add("i5CoronadoApproachNB","Interstate 5","South of Exit 4","Coronado",trace.i5CoronadoApproachNB,
    "freeway",true,{forward:4,backward:0,center:false},"i5CoronadoApproachNB","estimate");
  for(const dir of ["SB","NB"] as const) {
    const sb=dir==="SB";
    add("i5"+dir,"Interstate 5",sb?"Palm":"Coronado",sb?"Coronado":"Palm",sb?trace.i5SB:trace.i5NB,"freeway",true,
      {forward:4,backward:0,center:false},"i5"+dir,"estimate");
  }
  // The county Old Palm trace follows the opposite carriageway east of Delaware.
  const fork=trace.strandCurve.findIndex(p=>p[0]<4317), node=trace.strandCurve[fork];
  add("palm-ninth","Palm Ave","9th","Delaware",trace.strandCurve.slice(0,fork+1),"arterial",true,
    {forward:2,backward:3,center:false},"ninth-merge","photo");
  const movement={forward:2,backward:0,center:false};
  add("strand","Palm fork","Delaware","Silver Strand",trace.strandCurve.slice(fork),"fork",true,movement);
  add("beach","Palm fork","Delaware","Old Palm",[node,...trace.palmBeach.filter(p=>p[0]<node[0] && p[0]>=oldPalmSeventh[0])],"fork",true,movement);
  list.push(...shoreSegments());
  return list;
}

// Offsets in metres to the right of the reference line, from start to end.
// This is a through-lane recipe before parking, bike and curb fitting.
function layout(counts:Counts) {
  const {forward,backward,center}=counts;
  const {laneWidth}=streetSection({lanes:counts,bikes:false,left:"none",right:"none"});
  const n=forward+backward+Number(center);
  const offsets=Array.from({length:n},(_,i)=>+((i+.5-n/2)*laneWidth).toFixed(3));
  return {laneWidth,backward:offsets.slice(0,backward),forward:offsets.slice(n-forward),
    turn:center?offsets[backward]:null};
}

export function buildPalmGrid(edits:Record<string,GridEdit>={}) {
  if(!edits || typeof edits!=="object" || Array.isArray(edits))throw Error("Expected lane choices by segment.");
  const list=survey();
  const byId=new Map(list.map(s=>[s.id,s]));
  const selected:GridSegment[]=[];
  for(const [id,change] of Object.entries(edits)) {
    const s=byId.get(id);
    if(!s || !change || typeof change.center!=="boolean" || typeof change.verified!=="boolean")
      throw Error("Invalid lane change for "+id);
    const {forward,backward}=streetFlow(change);
    if(backward && ["ramp","freeway","fork"].includes(s.kind))throw Error("One-way movement at "+id);
    if(change.center && !(forward && backward))throw Error("A shared turn lane needs both directions.");
    // Preserve saved through counts when an old edit predates the divider.
    s.lanes={forward,backward,center:!s.raisedMedian && change.center};
    s.source=change.verified?"verified":"selected";
    selected.push(s);
  }
  const segments=list.map(s=>{
    const lengthM=+s.points.slice(1).reduce((len,[x,z],i)=>len+Math.hypot(x-s.points[i][0],z-s.points[i][1]),0).toFixed(2);
    // No chaining suggestions, crossing a profile break or overwriting an
    // explicit value. Conflicting choices need an in-person tie-break.
    const peers=selected.filter(other=>other.group===s.group);
    let suggestedFrom:string|undefined;
    if(!selected.includes(s) && peers.length && peers.every(p=>JSON.stringify(p.lanes)===JSON.stringify(peers[0].lanes))) {
      s.source="inherited";
      s.lanes=s.raisedMedian && peers[0].lanes ? {...peers[0].lanes,center:false} : peers[0].lanes;
      suggestedFrom=peers[0].id;
    }
    return {...s,lengthM,suggestedFrom,section:s.lanes?layout(s.lanes):null};
  });
  // Keep turn storage and the bus berth out of the through count. Carry
  // approach-specific observations separately from propagating road edits.
  const stops=strandStops.map(({markings,...stop})=>({...stop,bounds:markings.cuts}));
  return {segments,shore:shorePlan(segments),approaches:structuredClone({ninth:palmNinth,fork:palmFork,stops})};
}
