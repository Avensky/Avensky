import trace from "./palmGridTrace.json" with {type:"json"};
import data from "./palmShoreTrace.json" with {type:"json"};
import type { GridSegment } from "./palmGrid.ts";

import profile from "./ibEighthGround.json" with {type:"json"};

const {routes,links,junctions}=data;
const first=(p:number[][])=>p[0];
const last=(p:number[][])=>p.at(-1)!;
const same=(a:number[],b:number[])=>a[0]===b[0] && a[1]===b[1];
const id=(name:string)=>name.toLowerCase().replaceAll(/[^a-z0-9]+/g,"-").replace(/-$/,"");
const one={forward:1,backward:1,center:false};
export const oldPalmSeventh=last(routes.oldPalm);

// Split only at exact edge junctions, in travel order. Two T intersections
// with the same name keep their own station and the side of each approach.
function blocks(street:string, line:number[][], start:string, end:string) {
  const stops=line.flatMap((p,i)=>{
    if(!i || i===line.length-1)return [];
    const node=junctions.find(j=>same(p,j.point));
    if(!node)return [];
    const arms=node.arms.filter(([road])=>road!==street);
    const [road,side]=arms[0];
    const offset=arms.length===1 && junctions.some(j=>j!==node &&
      j.arms.some(([r])=>r===street) && j.arms.some(([r])=>r===road));
    return [{i,name:road+(offset?" ("+side+")":"")}];
  });
  const nodes=[{i:0,name:start},...stops,{i:line.length-1,name:end}];
  return nodes.slice(1).map(({i,name},k)=>{
    const a=nodes[k];
    return {street,from:a.name,to:name,points:line.slice(a.i,i+1)};
  });
}

// County trace stops at Encina. Keep the short, inferred approach separate
// so an edit there never changes the surveyed line or its saved lane choices.
const elm=links.elmEast.filter(p=>Math.abs(p[0]-first(links.eighth)[0])<1);
if(elm.length!==1)throw Error("Check Elm at 8th");
const center=elm[0];

// Three mapped arms. Use a single counterclockwise lane as a review
// estimate. Keep the island and approach tangents independent of ground.
export function elmCircle() {
  const radius=5.6, lane=3.6;
  const ring=Array.from({length:65},(_,i)=>{
    const a=-2*Math.PI*(i%64)/64;
    return [center[0]+radius*Math.cos(a),center[1]+radius*Math.sin(a)];
  });
  const index=links.elmEast.indexOf(center);
  const arms=[links.elmEast[index-1],links.elmEast[index+1],first(links.eighth)].map(end=>{
    const dx=end[0]-center[0],dz=end[1]-center[1],len=Math.hypot(dx,dz);
    const at=(along:number,right:number)=>[center[0]+(along*dx-right*dz)/len,center[1]+(along*dz+right*dx)/len];
    // Right-hand traffic enters on the left of the outward axis.
    const approach=(side:number)=>[at(18,side*lane/2),at(10,side*lane/2),
      at(radius,side*radius),at(0,side*radius)];
    return {entry:approach(-1),exit:approach(1).reverse()};
  });
  return {center,ring,arms,lane,island:radius-lane/2};
}

// MTS 933 eastbound and 934 westbound. The stop names fix intersections,
// not surveyed sign positions. Keep furniture on the sidewalk side of the
// boarding area and away from the junction. Offsets are design estimates.
export function curbPlans(segments:GridSegment[]) {
  return ["8th St","Connecticut St","California St","4th St","3rd St","Seacoast Dr"].flatMap(street=>
    (street==="California St"?[934]:[933,934]).map(route=>{
      const side=route===933?1:-1;
      const node=junctions.find(j=>j.arms.some(a=>a[0]==="Imperial Beach Blvd") &&
        j.arms.some(([name,arm])=>name===street && (street!=="4th St" || arm===(side===1?"S":"N"))))!;
      const [x,z]=node.point;
      // Use the east block to avoid the closely spaced Delaware legs.
      const block=segments.find(s=>s.street==="Imperial Beach Blvd" && same(last(s.points),node.point))!;
      const lanes=block.lanes!;
      const active=side===1?lanes.backward>0:lanes.forward>0;
      const curb=(lanes.forward+lanes.backward+Number(lanes.center))*1.65+2.4;
      // Project a common straight berth onto the first 35 m of the traced
      // block. Use its local frame for BOTH the preview and collision plan.
      let ex=x, ez=z, remaining=35;
      for(let i=block.points.length-2;i>=0 && remaining>0;i--){
        const dx=block.points[i][0]-ex, dz=block.points[i][1]-ez;
        const length=Math.hypot(dx,dz);
        if(!length)continue;
        const step=Math.min(length,remaining);
        ex+=dx*step/length;
        ez+=dz*step/length;
        remaining-=step;
      }
      const span=Math.hypot(ex-x,ez-z);
      const tx=span?(ex-x)/span:1, tz=span?(ez-z)/span:0;
      const at=(along:number,back:number)=>[
        x+along*tx-side*(curb+back)*tz,z+along*tz+side*(curb+back)*tx
      ];
      // Reserve the Palm B01 bench envelope, sign foot and lamp flange.
      // These are editor footprints only until ground and amenities are verified.
      const footprint=(kind:string,along:number,back:number,width:number,depth:number)=>({
        id:[block.id,route,kind].join(":"),kind,along,back,width,depth,
        center:at(along,back),yaw:-Math.atan2(tz,tx),
      });
      const pole=footprint("sign",22+side*8,.55,.20,.20);
      const bench=footprint("bench",22,3.1,2.3264,.671);
      const lamp=footprint("lamp",35,.7,.46,.46);
      const walk=footprint("walk",24,1.8,24,1.6);
      const boarding=footprint("boarding",22+side*5,1.25,3,2.5);
      const solids=[pole,bench,lamp];
      const clear=remaining===0 && span>=34.9 && solids.every(s=>[walk,boarding].every(zone=>
        Math.abs(zone.along-s.along)*2>=zone.width+s.width ||
        Math.abs(zone.back-s.back)*2>=zone.depth+s.depth));
      return {street,route,block:block.id,active:active && clear,clear,point:node.point,walk,boarding,solids,
        berth:[at(13,0),at(31,0)],pole:pole.center,bench:bench.center,lamp:lamp.center};
    }));
}

const connectors=[
  ["second","2nd St","Palm","IB Blvd"],["third","3rd St","Palm","IB Blvd"],
  ["fourthNorth","4th St","Palm","Elm (west)"],["fourthSouth","4th St","Elm (east)","IB Blvd"],
  ["fifth","5th St","Palm","Elm"],["connecticut","Connecticut St","Elm","IB Blvd"],
  ["seventh","7th St","Old Palm","IB Blvd"],["delaware","Delaware St","Encina","IB Blvd"],
  ["eighth","8th St","Encina","IB Blvd"],["elmBeach","Elm Ave","Seacoast","7th (south)"],
  ["elmEast","Elm Ave","7th (north)","9th"],["encina","Encina Ave","7th","9th"],
  ["donaxBeach","Donax Ave","Seacoast","4th"],["donaxEast","Donax Ave","7th","9th"],
] as const;

export function shoreSegments():GridSegment[] {
  const list:GridSegment[]=[];
  for(const block of blocks("Imperial Beach Blvd",routes.boulevard,"9th","Seacoast Dr")) {
    // The city project covers several cross sections. Keep the civic,
    // estuary and beachfront estimates independent, including bike space.
    const zone=first(block.points)[0]>last(links.connecticut)[0] ? "civic":
      first(block.points)[0]>last(links.third)[0]?"estuary":"beach";
    list.push({...block,id:"ib-"+id(block.from),kind:"arterial",installed:false,
      group:"ib-"+zone,lanes:{...one,center:zone!=="beach"},source:"estimate",
      fieldCheck:zone==="beach"?"Check where the bike route changes and the center lane ends.":
        zone==="estuary"?"Check the path, parking angle and center lane breaks.":"Check turn pockets, curb extensions and bike buffers."});
  }
  for(const block of blocks("Seacoast Dr",routes.seacoast,"IB Blvd","Palm Ave")) {
    list.push({...block,id:"coast-"+id(block.from),kind:"connector",installed:false,
      group:first(block.points)[1]>first(links.elmBeach)[1]?"coast-south":"coast-north",
      lanes:{...one},source:"estimate",fieldCheck:"Check crossings, parking and which beach accesses allow cars."});
  }
  for(const block of blocks("Palm Ave",routes.oldPalm,"Seacoast Dr","7th St")) {
    const narrow=first(block.points)[0]<first(links.third)[0];
    // The installed road starts short of the Seacoast intersection.
    list.push({...block,id:"old-palm-"+id(block.from),kind:"arterial",installed:block.from!=="Seacoast Dr",
      group:narrow?"old-palm-beach":"old-palm-east",source:"estimate",
      lanes:narrow?{...one,center:true}:{forward:2,backward:2,center:false},
      fieldCheck:narrow?"City plan shows a center turn lane west of 3rd. Check breaks at the beach.":"Check the widening east of 3rd and the approach to 7th."});
  }
  for(const segment of list)segment.shore=true;
  list.push({street:"8th St",from:"Elm",to:"Encina",points:[center,first(links.eighth)],
    id:"shore-eighth-elm",group:"shore-eighth-elm",kind:"connector",installed:false,
    lanes:{...one},source:"estimate"});
  for(const [key,street,from,to] of connectors) {
    const name="shore-"+key;
    list.push({street,from,to,id:name,points:links[key],kind:"connector",installed:false,
      group:name,lanes:{...one},source:"estimate"});
  }
  return list;
}

// The eastbound return is a guide over existing carriageways. Preserve
// one editable lane record for the existing approach to 9th.
export function shorePlan(segments:GridSegment[]) {
  const route=segments.filter(s=>s.shore);
  const tie=routes.return;
  if(!route.length || !same(first(route[0].points),last(trace.saturn)) || !same(last(tie),first(trace.palmEast)))
    throw Error("Missing shore route endpoints");
  const stops=new Map(junctions.map(j=>[j.point.join(),j]));
  const stations:{point:number[]; arms:string[][]; distanceM:number; shape:string}[]=[];
  let length=0;
  let prev=first(route[0].points);
  function follow(points:number[][]) {
    if(!same(prev,first(points)))throw Error("Disconnected shore route");
    for(const p of points) {
      length+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);
      const node=stops.get(p.join());
      if(node) {
        const sides=new Set(node.arms.map(a=>a[1]));
        const shape=sides.size!==node.arms.length || node.arms.length>4?"split":
          node.arms.length===3?"T":"four-way";
        stations.push({...node,shape,distanceM:+length.toFixed(2)});
        stops.delete(p.join());
      }
      prev=p;
    }
  }
  const blocks=route.map(s=>{
    const startM=+length.toFixed(2);
    follow(s.points);
    return {id:s.id,startM};
  });
  const returnM=+length.toFixed(2);
  follow(tie);
  if(stops.size)throw Error("Missing shore junction");
  const blocked=route.filter(s=>!s.lanes?.forward).map(s=>s.id);
  if(!segments.find(s=>s.id==="palm-ninth")?.lanes?.backward)blocked.push("palm-ninth");
  return {eighth:{...elmCircle(),profile},busStops:curbPlans(segments),blocks,stations,returnM,returnGuide:tie,lengthM:+length.toFixed(2),blocked};
}
