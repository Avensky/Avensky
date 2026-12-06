import { buildDrivingMap, type DrivingLane } from "../../navigation/lanes/drivingLanes.ts";
import { emptyLayout, parseLayout, type LayoutGroup, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { fillBlock } from "./geoBlocks.ts";
import { geoRoads, streetSegments } from "./geoRoads.ts";
import { readStreets, type Point } from "./geoStreets.ts";
import { districtTerrain, type Relief } from "./geoTerrain.ts";
import { checkLiveDistrict } from "./liveDistrict.ts";

// An original six-street sketch around the Santa Fe Depot. C Street runs
// through the rail district here to make four playable blocks. These are
// deliberately approximate design coordinates, not surveyed centerlines.
const sketch:[string,Point,Point][]=[
  ["Pacific Highway",[-117.17113,32.71795],[-117.17143,32.71585]],
  ["Kettner Boulevard",[-117.16925,32.71795],[-117.16925,32.71585]],
  ["India Street",[-117.16812,32.71795],[-117.16812,32.71585]],
  ["West B Street",[-117.17113,32.71795],[-117.16812,32.71795]],
  ["West C Street",[-117.17128,32.71690],[-117.16812,32.71690]],
  ["West Broadway",[-117.17143,32.71585],[-117.16812,32.71585]],
];
export const depotStreets=JSON.stringify({type:"FeatureCollection",features:sketch.map(([name,a,b])=>({
  type:"Feature",properties:{name},geometry:{type:"LineString",coordinates:[a,b]}
}))});

export type GeoRecipe={source?:string;scale:number;relief:Relief;fill:boolean;seed:number};
export const geoDefault:GeoRecipe={scale:.8,relief:"Hills",fill:true,seed:17};
const motifs=["museum","plaza","depot","tower"] as const;
const titles=["Gallery Row","Mariner’s Square","Depot Quarter","Pacific Crown"];

function spawn(lane:DrivingLane,team:"red"|"blue"){
  const {start:a,end:b}=lane;
  // Opposing lane centers alone are inside the 6 m multiplayer spawn exclusion.
  const t=Math.max(0,.5-6/lane.length);
  const position:V3=[a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t];
  return {id:"spawn-"+team+"-1",team,position,yaw:Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI};
}

export function geographicDistrict(recipe:GeoRecipe=geoDefault){
  const {source,scale,relief,fill,seed}=recipe;
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff || !["Flat","Hills","Valley"].includes(relief))
    throw Error("Choose a valid district profile and mix.");
  const pilot=source===undefined;
  const graph=readStreets(source??depotStreets,scale);
  const terrain=districtTerrain(graph,relief,pilot);
  const {roads,walks,junctions,distance}=geoRoads(graph,terrain);
  const groups:LayoutGroup[]=[], objects:LayoutObject[]=[];
  function area(id:string,name:string,items:LayoutObject[]){
    if(!items.length)return;
    groups.push({id,name,parentId:null,kind:"district",objectIds:items.map(o=>o.id)});
    objects.push(...items);
  }
  area("geo-streets","Street network",[...roads,...junctions]);
  area("geo-paths","Sidewalks",walks);
  area("geo-land",pilot?"Bay and hills":"Terrain",terrain.items);
  const obstacles=streetSegments(graph);
  let lots=0;
  if(fill)for(const [i,ids] of graph.blocks.entries()){
    const block="geo-block-"+i,ring=ids.map(id=>graph.nodes[id]);
    const items=fillBlock(block,ring,terrain.height,seed,pilot?motifs[i]:undefined,obstacles);
    lots+=items.filter(o=>o.id.endsWith("-landmark")||o.id.includes("-lot-")).length;
    area(block,pilot?titles[i]:"Block "+(i+1),items);
    if(objects.length>2048)throw Error("Use Streets only or import fewer blocks to fit live testing.");
  }
  const {lanes}=buildDrivingMap(objects);
  if(lanes.length!==roads.length*2)throw Error("A lane is obstructed. Try a wider scale, fewer streets or Streets only.");
  const boulevard=new Set(roads.filter(o=>pilot && o.name==="West Broadway").map(o=>o.id));
  const starts=pilot?lanes.filter(l=>boulevard.has(l.road)):lanes;
  const lane=starts.reduce((best,l)=>l.length>best.length?l:best);
  const reverse=lanes.find(l=>l.road===lane.road && l.from===lane.to && l.to===lane.from)!;
  const red=spawn(lane,"red");
  let blue=spawn(reverse,"blue");
  const clearance=({position:[x,,z]}:typeof blue)=>Math.hypot(x-red.position[0],z-red.position[2]);
  if(clearance(blue)<=6.1){
    // A short graded street may be split into several small slabs. Use
    // another lane along the street instead of overlapping the first car.
    for(const l of lanes){
      const candidate=spawn(l,"blue");
      if(clearance(candidate)>clearance(blue))blue=candidate;
    }
    if(clearance(blue)<=6.1)throw Error("Too little space for two starts. Choose Flat or import a longer street.");
  }
  const title=pilot?"San Diego · Depot Quarter":"Imported district";
  const layout=parseLayout({...emptyLayout(COASTAL_MAP_ID),title,ground:false,repeat:false,objects,groups,
    spawns:[red,blue]});
  const description=[pilot?"San Diego inspired":"GeoJSON",graph.origin.map(n=>n.toFixed(6)).join(", "),
    Math.round(scale*100)+"%",relief,fill?"Mix "+seed:"Streets only"].join(" · ");
  const budget=checkLiveDistrict(layout,description);
  const elevations=[...graph.nodes.map(([x,z])=>terrain.height(x,z)),...terrain.stations.map(x=>terrain.height(x,0))];
  const rise=Math.max(...elevations)-Math.min(...elevations);
  return {layout,graph,budget,description,distance,rise,lots,lanes:lanes.length};
}

// Effective speed includes stops. Solve the shortest cross-district route
// between the outermost junctions instead of adding up all the side streets.
export function travelPlan({graph}:ReturnType<typeof geographicDistrict>,pace:20|30|45){
  const {nodes,edges}=graph;
  const range=(i:number)=>Math.max(...nodes.map(n=>n[i]))-Math.min(...nodes.map(n=>n[i]));
  const axis=range(0)>=range(1)?0:1;
  const order=nodes.map((_,i)=>i).sort((a,b)=>nodes[a][axis]-nodes[b][axis]);
  const dist=nodes.map(()=>Infinity),unvisited=new Set(order);
  dist[order[0]]=0;
  while(unvisited.size){
    let i=-1;
    for(const v of unvisited)if(i===-1 || dist[v]<dist[i])i=v;
    unvisited.delete(i);
    for(const {a,b} of edges){
      if(a!==i && b!==i)continue;
      const j=i===a?b:a;
      dist[j]=Math.min(dist[j],dist[i]+Math.hypot(nodes[a][0]-nodes[b][0],nodes[a][1]-nodes[b][1]));
    }
  }
  const metres=dist[order.at(-1)!];
  return {metres,seconds:metres*3.6/pace,cityKm:pace*40/60};
}
