import laneInventory from "./coronadoThroughLanes.json" with {type:"json"};
import island from "./coronadoIsland.json" with {type:"json"};
import strandNorth from "./strandNorth.json" with {type:"json"};
import strandSouth from "./strandTrace.json" with {type:"json"};
import { strandStops } from "./strandJunctions.ts";

type Point=readonly number[];
type Road={tlid:number;from:number;to:number;name:string;structure:string;access?:string;points:number[][]};
type Node={id:number;point:number[];roads:number[]};
type Network={roads:Road[];nodes:Node[];toNinth?:number[]};
export type NetworkApproach={
  junction:string;road:string;direction:string;point:number[];lanes:string[]|null;
  forbidden:string[];auxiliary:string|null;evidence:"user-confirmed"|"project-reviewed"|"requires-review";
  node:number|null;incoming:number|null;
};
export type NetworkTurn={
  node:number;from:number;to:number;movement:"through"|"left"|"right";
  evidence:"reviewed-itinerary"|"approach-markings";points:number[][];
};
const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1];
const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0];
const unit=(a:Point,b:Point)=>[(b[0]-a[0])/dist(a,b),(b[1]-a[1])/dist(a,b)];
const displace=(p:Point,d:Point,len:number)=>[p[0]+d[0]*len,p[1]+d[1]*len];

// A circular fillet, tangent to both surveyed legs. Limit the distance removed
// from each leg so adjacent fillets always leave a shared straight tangent.
function fillet(before:Point,joint:Point,after:Point,radius:number,deviation:number) {
  const inLength=dist(before,joint),outLength=dist(joint,after);
  if (Math.min(inLength,outLength)<.001) return [];
  const u=unit(before,joint),v=unit(joint,after);
  const delta=Math.atan2(cross(u,v),dot(u,v)), angle=Math.abs(delta);
  // Keep survey cusps explicit. A hairpin needs its own surveyed return.
  if (angle<.002 || angle>Math.PI*5/6) return [];
  const trim=Math.min(radius*Math.tan(angle/2),Math.min(inLength,outLength)*.45,deviation/Math.tan(angle/4));
  const r=trim/Math.tan(angle/2), sign=Math.sign(delta);
  const first=displace(joint,u,-trim), normal=[-u[1]*sign,u[0]*sign];
  const steps=Math.max(2,Math.ceil(angle/(Math.PI/60)),Math.ceil(r*angle/2));
  const result=[first];
  for (let i=1;i<steps;i++) {
    const phi=angle*i/steps;
    result.push(displace(displace(first,u,r*Math.sin(phi)),normal,r*2*Math.sin(phi/2)**2));
  }
  result.push(displace(joint,v,trim));
  return result;
}

// [east,south] in metres. Junction and grade stations remain defined in
// the source frame. The fitted centerline stays within 35 cm of each bend.
export function roundRoadTrace(points:readonly Point[]):number[][] {
  const unique:number[][]=[];
  for (const p of points) {
    if (p.length!==2 || !p.every(Number.isFinite)) throw Error("Expected finite road XZ in metres");
    if (!unique.length || dist(unique[unique.length-1],p)>0) unique.push([...p]);
  }
  if (unique.length<3) return unique;
  const result=[unique[0]];
  for (let i=1;i<unique.length-1;i++) {
    const arc=fillet(unique[i-1],unique[i],unique[i+1],45,.35);
    if (arc.length) result.push(...arc);
    else result.push(unique[i]);
  }
  result.push(unique[unique.length-1]);
  return result;
}

// The signed incoming TIGER TLID selects the photographed carriageway. At a
// divided road a single photograph can describe a turn across two nodes.
// Only draw the specific receiving edges which share a real source node.
type Binding={incoming:number;outgoing?:number[]};
const bindings:Record<string,Binding>={
  "7th/75/NB":{incoming:636005356,outgoing:[636468050,-636005354]},
  "7th/75/SB":{incoming:195704543,outgoing:[612889611,195704545]},
  "7th/7th/NB":{incoming:-195704545,outgoing:[-636005355,612889611]},
  "7th/7th/SB":{incoming:636005354},
  "Rainbow/75/NB":{incoming:636468050,outgoing:[636005374]},
  "Rainbow/75/SB":{incoming:632902764,outgoing:[195704542]},
  "Rainbow/Rainbow/EB":{incoming:-195688281},
  "Palm7th/7th/NB":{incoming:-612867994},
  "Palm7th/7th/SB":{incoming:195704545},
  "Palm7th/Palm/EB":{incoming:195704541},
  "PalmRainbow/Rainbow/SB":{incoming:195354729},
};

const termini=(road:Road,ref:number)=>ref>0?[road.from,road.to]:[road.to,road.from];
const travelPoints=(road:Road,ref:number)=>ref>0?road.points:road.points.slice().reverse();
const key=(p:Point)=>p[0]+","+p[1];

// Match every vertex in a directed, reviewed trace. The northern Strand
// trace contains a cartographic splice near the Cays. Only whole source
// edges are accepted, and the two sides of that splice will never connect
// unless the underlying node IDs actually match.
function traceEdges(trace:number[][],roads:Road[]) {
  const positions=new Map<string,number[]>();
  trace.forEach((p,i)=>{
    const k=key(p), rows=positions.get(k)??[];
    rows.push(i); positions.set(k,rows);
  });
  const edges:{start:number;end:number;ref:number}[]=[];
  for (const r of roads) for (const sign of [1,-1]) {
    const points=travelPoints(r,sign), indices=positions.get(key(points[0]))??[];
    for (const start of indices) {
      if (points.every((p,i)=>trace[start+i] && key(p)===key(trace[start+i])))
        edges.push({start,end:start+points.length-1,ref:sign*r.tlid});
    }
  }
  return edges;
}

// Published typical *two-direction totals* between junctions. Neither source
// specifies the allocation at every stop line or a count per TIGER edge.
const profiles=[
  {name:"Silver Strand Boulevard",throughTotal:4,scope:"Typical divided mainline, Coronado Street to Imperial Beach city limit (2015 existing conditions).",
    source:"https://cnrsw.cnic.navy.mil/Portals/84/NAVBASE_Coronado/Documents/NBC_Costal_Campus/NBC%20CC%20FEIS%20Vol.%202.pdf#page=119"},
  {name:"Orange Avenue",throughTotal:4,scope:"Typical corridor section between Third Street and Pomona Avenue (2015 existing conditions).",
    source:"https://cnrsw.cnic.navy.mil/Portals/84/NAVBASE_Coronado/Documents/NBC_Costal_Campus/NBC%20CC%20FEIS%20Vol.%202.pdf#page=119"},
];

export function buildNetworkMovements(grid:Network) {
  const roads=new Map(grid.roads.map(r=>[r.tlid,r])), nodes=new Map(grid.nodes.map(n=>[n.id,n]));
  const approaches:NetworkApproach[]=[], turns=new Map<string,NetworkTurn>();
  const restrictions=new Map<number,typeof strandStops[number]["forbidden"]>();
  for (const stop of strandStops) {
    const arm=bindings[[stop.junction,stop.road,stop.dir].join("/")];
    if (arm && stop.forbidden.length && !stop.provisional) restrictions.set(arm.incoming,stop.forbidden);
  }
  function connect(from:number,to:number,evidence:NetworkTurn["evidence"],lanes?:readonly string[]) {
    const a=roads.get(Math.abs(from)),b=roads.get(Math.abs(to));
    if (!a || !b || a===b) return;
    if ([a,b].some(r=>r.access==="private-or-restricted" || r.access==="classification-review")) return;
    if (evidence==="approach-markings" && (a.structure!=="surface-candidate" || b.structure!=="surface-candidate")) return;
    const id=termini(a,from)[1], node=nodes.get(id);
    if (!node || id!==termini(b,to)[0] || !node.roads.includes(a.tlid) || !node.roads.includes(b.tlid)) return;
    const p=travelPoints(a,from),q=travelPoints(b,to),joint=node.point;
    if (dist(p[p.length-1],joint)>.02 || dist(q[0],joint)>.02) return;
    const before=p.slice().reverse().find(pt=>dist(pt,joint)>.01), after=q.find(pt=>dist(pt,joint)>.01);
    if (!before || !after) return;
    const u=unit(before,joint),v=unit(joint,after),angle=Math.atan2(cross(u,v),dot(u,v));
    if (Math.abs(angle)>Math.PI*5/6) return;
    const movement=Math.abs(angle)<Math.PI/5?"through":angle>0?"right":"left";
    if (movement==="left" && restrictions.get(from)?.includes("left")) return;
    if (lanes && !lanes.some(l=>l.includes({through:"T",right:"R",left:"L"}[movement]))) return;
    const aCap=displace(joint,u,-Math.min(20,.45*dist(before,joint)));
    const bCap=displace(joint,v, Math.min(20,.45*dist(after,joint)));
    const points=fillet(aCap,joint,bCap,9,4);
    // Include short lead-ins so straight movements are observable and every
    // rounded movement has exact approach/departure tangents at its endpoints.
    turns.set(from+":"+to,{node:id,from,to,evidence,movement,points:[aCap,...(points.length?points:[joint]),bCap]});
  }
  for (const route of [island.toBridge,island.fromBridge])
    for (let i=1;i<route.length;i++) connect(route[i-1],route[i],"reviewed-itinerary");
  const north=traceEdges(strandNorth,grid.roads), south=traceEdges(strandSouth,grid.roads);
  for (const stream of [north,south]) {
    for (const a of stream) for (const b of stream) {
      if (a.end===b.start) connect(a.ref,b.ref,"reviewed-itinerary");
    }
  }
  // The steering trace discards part of each overlapping Cays terminal.
  // Preserve each surveyed chain up to its own endpoint (FROM_NINTH and
  // FROM_ORANGE in logan-census.py). These two terminal TLIDs do not join.
  connect(636468036,636005456,"reviewed-itinerary");
  connect(-195709648,-195709645,"reviewed-itinerary");
  for (const edge of north) if (edge.end===strandNorth.length-1)
    connect(edge.ref,island.toBridge[0],"reviewed-itinerary");
  for (const edge of south) if (edge.start===0)
    connect(island.fromBridge[island.fromBridge.length-1],edge.ref,"reviewed-itinerary");
  if (grid.toNinth?.length) {
    const chain=grid.toNinth;
    for (const edge of south) if (edge.end===strandSouth.length-1)
      connect(edge.ref,chain[0],"reviewed-itinerary");
    for (let i=1;i<chain.length;i++) connect(chain[i-1],chain[i],"reviewed-itinerary");
  }

  for (const stop of strandStops) {
    const binding=bindings[[stop.junction,stop.road,stop.dir].join("/")];
    const point=[(stop.left[0]+stop.right[0])/2,(stop.left[2]+stop.right[2])/2];
    const road=binding && roads.get(Math.abs(binding.incoming));
    const node=road && nodes.get(termini(road,binding.incoming)[1]);
    const valid=road && node && dist(node.point,point)<=55 && node.roads.includes(road.tlid);
    const evidence=stop.provisional?"requires-review":stop.junction==="7th" && stop.road==="75"?"user-confirmed":"project-reviewed";
    approaches.push({junction:stop.junction,road:stop.road,direction:stop.dir,point,
      lanes:stop.provisional?null:stop.lanes.slice(),forbidden:stop.forbidden.slice(),auxiliary:stop.auxiliary,
      node:valid?node.id:null,incoming:valid?binding.incoming:null,evidence});
    if (valid && !stop.provisional)
      for (const out of binding.outgoing??[]) connect(binding.incoming,out,"approach-markings",stop.lanes);
  }
  // HPMS facility 2 reports both directions combined, even when Census has
  // separate carriageways. The one-way counts still do not locate a lane or
  // identify auxiliary turns. Keep the inventory separate from stop markings.
  const edges=laneInventory.edges.filter(e=>roads.has(e.tlid)).map(e=>({...e,
    scope:e.facility===1?"one-way-facility":"both-directions-combined"}));
  return {approaches,turns:[...turns.values()],profiles,laneInventory:{...laneInventory,edges}};
}
