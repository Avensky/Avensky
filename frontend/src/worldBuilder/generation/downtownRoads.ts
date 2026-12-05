import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { circuitGate } from "./circuitGate.ts";
import { colliderBox } from "./excavation.ts";
import { guidePost } from "./fixturePieces.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { distance } from "./linkCurves.ts";
import { roadEdges } from "./roadEdges.ts";

type Point=[number,number];
const at=([x,z]:Point):V3=>[x,0,z];
const corner=(x:number,z:number,start:number)=>Array.from({length:13},(_,i):V3=>{
  const a=(start+i/12)*Math.PI/2;
  return [x+40*Math.cos(a),0,z+40*Math.sin(a)];
});

// Twelve metres of flat pavement at each junction belong to the crossing.
// Keep the remaining sockets exactly on its edges, including the two
// junctions at the ends of the market S bends.
export function downtownPlan() {
  const pit:Point=[0,-122],east:Point=[108,-122],north:Point=[108,294],
    market:Point=[-108,294],west:Point=[-216,62],south:Point=[-108,-122];
  const descent:Point=[156,-122],exit:Point=[156,294];
  const cut=Array.from({length:43},(_,i):V3=>{
    const z=-82+8*i;
    const t=Math.min(1,Math.min(i,42-i)/15);
    // Ease into a constant grade over the first and last fifth of each ramp.
    const u=Math.min(t,1-t);
    const rise=u<.2?u*u/.4:u-.1;
    return [216,-7.6*(t<.5?rise/.8:1-rise/.8),z];
  });
  const bends=Array.from({length:35},(_,i):V3=>[102-i*6,0,294-34*Math.sin(i*Math.PI/34)**2]);
  const runs:[string,Point,V3[],Point][]=[
    ["Civic straight",pit,[[6,0,-122],[102,0,-122]],east],
    ["Theater approach",east,[[114,0,-122],[150,0,-122]],descent],
    ["Exchange tunnel",descent,[[162,0,-122],...corner(176,-82,-1),...cut.slice(1,-1),...corner(176,254,0),[162,0,294]],exit],
    ["Arcade approach",exit,[[150,0,294],[114,0,294]],north],
    ["Market bends",north,bends,market],
    ["Hotel row",market,[[-114,0,294],...corner(-176,254,1),[-216,0,68]],west],
    ["Garden turn",west,[[-216,0,56],...corner(-176,-82,2),[-114,0,-122]],south],
    ["Civic return",south,[[-102,0,-122],[-6,0,-122]],pit],
  ];
  // Bound chord length for excavation batches, rail fitting and tire probes.
  const sections=runs.map(([name,from,points,to])=>{
    const path=[points[0]];
    points.slice(1).forEach((p,i)=>{
      const a=points[i], steps=Math.ceil(distance(a,p)/14);
      for(let j=1;j<=steps;j++) path.push(a.map((v,k)=>v+(p[k]-v)*j/steps) as V3);
    });
    return {name,from:at(from),to:at(to),path};
  });
  const streets:[Point,Point][]=[];
  for(const x of [-108,108]) {
    for(const [a,b] of [[-122,62],[62,110],[110,294]]) streets.push([[x,a],[x,b]]);
  }
  streets.push([west,[-108,62]],[[-108,62],[108,62]],[[-108,110],[108,110]]);
  streets.push([descent,[156,62]],[[156,110],exit],[[108,62],[156,62]],[[108,110],[156,110]]);
  // A continuous surface turn above the cut has no tunnel junction.
  const arcade=Array.from({length:13},(_,i):V3=>[162+128*i/12,0,62]);
  for(let i=1;i<=20;i++) {
    const angle=(i/20-.5)*Math.PI;
    arcade.push([290+24*Math.cos(angle),0,86+24*Math.sin(angle)]);
  }
  for(let i=1;i<=12;i++) arcade.push([290-128*i/12,0,110]);
  const metres=sections.reduce((sum,{path})=>sum+12+path.slice(1).reduce((d,p,i)=>d+distance(path[i],p),0),0);
  return {sections,streets,arcade,metres};
}

function junction(id:string,[x,,z]:V3) {
  const cross=colliderBox(id,"intersection",[x,-.3,z],[12,.3,12],"#424749");
  cross.name="Crossing · "+x+" / "+z;
  return cross;
}

function tunnel() {
  const items:LayoutObject[]=[];
  const add=(id:string,piece:string,p:V3,size:V3,color:string,solid=true)=>
    items.push(colliderBox("metro-"+id,piece,p,size,color,0,solid));
  add("cover","excavated-tunnel-roof",[216,-1.65,86],[16,1.2,96],"#828787");
  for(const side of [-1,1]) {
    const x=216+side*7.5;
    add("wall-"+side,"tunnel-wall",[x,-8.2,86],[1,6.55,336],"#93989b");
    for(const z of [-22,194]) add("lip-"+side+"-"+z,"tunnel-wall",[x,-1.65,z],[1,2.45,120],"#b3b0aa");
    add("ribbon-"+side,"tile-band",[216+side*6.95,-6.1,86],[.12,.54,96],"#2f8491",false);
    for(const z of [38,134]) {
      add("portal-"+side+"-"+z,"portal-column",[x,-7.6,z],[1.2,9.4,2],"#285668");
    }
    for(let i=0;i<12;i++) {
      const id="metro-bore-light-"+(side<0?0:2)+"-"+i;
      const z=42+i*8;
      items.push(colliderBox(id,"pass-light",[216+side*3,-1.81,z],[3.8,.13,.5],"#ffe7b9",0,false));
      if(i%2===0) items.push(guidePost(id,[216+side*6.35,-7.6,z]));
    }
  }
  for(const z of [38,134]) add("lintel-"+z,"portal-beam",[216,-2,z],[16,2.9,1.6],"#d7b16a");
  return items;
}

export function downtownRoads() {
  const {sections,streets,arcade}=downtownPlan();
  const lap:LayoutObject[]=[], links:LayoutObject[]=[], edges:LayoutObject[]=[];
  const next=()=>"downtown-road-"+lap.length;
  for(const {name,from,to,path} of sections) {
    const road=landscapeRoad(path,"city",()=>name);
    fitBendJoints(road,path,[from,to]);
    for(const o of road) {o.id=next();lap.push(o);}
    const prefix="city-rail-"+lap.length;
    edges.push(...roadEdges(path,11,(side,i)=>prefix+"-"+side+"-"+i,[from,to]));
    lap.push(junction(to[0]===0?"downtown-junction":next(),to));
  }
  for(const x of [-108,108,156]) for(const z of [62,110]) links.push(junction("cross-"+x+"-"+z,[x,0,z]));
  for(const [[x,z],[u,v]] of streets) {
    const length=Math.hypot(u-x,v-z)-12;
    const road=colliderBox("avenue-"+x+"-"+z+"-"+u+"-"+v,"road",[(x+u)/2,-.3,(z+v)/2],[12,.3,length],"#51585b",x===u?0:90);
    road.name=x===u?"Civic avenue":"Market street";
    for(const offset of [-.36,0,.36]) road.parts.push({shape:"box",solid:false,color:offset?"#ece7da":"#f5b856",
      position:[offset,1.04,0],size:[.012,.07,1]});
    links.push(road);
  }
  const over=landscapeRoad(arcade,"arcade",()=>"Arcade promenade");
  const neighbors:[V3,V3]=[[156,0,62],[156,0,110]];
  fitBendJoints(over,arcade,neighbors);
  links.push(...over,...roadEdges(arcade,11,(s,i)=>"promenade-"+s+"-"+i,neighbors));
  return [{id:"city-lap",name:"Downtown Circuit",items:[circuitGate("downtown-start","Downtown Circuit"),...lap,...edges]},
    {id:"city-links",name:"Cross streets",items:links},{id:"city-bore",name:"Exchange tunnel",items:tunnel()}];
}
