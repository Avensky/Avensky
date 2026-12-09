import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { bajaCorridors, bajaDistricts } from "../roads/bajaCaliforniaCorridors.ts";
import { controlFixture } from "../roads/roadProfiles.ts";
import { region, ground, waterAt } from "./binationalGeo.ts";
import { hortonBlockPlan } from "./cityPlanningBlocks.ts";
import { colliderBox } from "./excavation.ts";
import { makeDeck } from "./geographicRoadDeck.ts";
import { landSurvey } from "./landSurvey.ts";
import { regionalAirportSites } from "./regionalAirports.ts";
import { sanDiegoDistricts } from "./sanDiegoDistricts.ts";

type Road = { id: string; name: string; points: V3[]; width: number; elevated: false };
type Footprint = { x: number; z: number; w: number; d: number; yaw: number };
type RoadShape = Pick<Road, "points" | "width">;
type Ground = (x:number, z:number) => number;
const degrees = 180 / Math.PI;
const study = hortonBlockPlan({ blockScale: .55, streetScale: .60 });
const origin = region.project(-117.1604, 32.7126);
const gridWidth = study.streets[0].width - 4.4; // reserve 2.2 m per side for walks
const motorwayNodes = {
  downtown: [-117.14754, 32.71107], palm: [-117.0872, 32.58336],
} as const;
const pierAnchor = region.project(-117.1317, 32.5801);
// The San Diego Tourism Authority records a 1,491-foot planked pier. Its approach sits on the
// in-game shoreline at the Seacoast Drive end of the municipal pier.
export const imperialBeachPier = {
  length: 1491 * .3048 / 8,
  source: "https://www.sandiego.org/c/sunny-7/7-piers-to-discover",
};
function grade(x:number, z:number): V3 { return [x, Math.max(1.2, ground(x,z) + .42), z]; }
function at(lon:number, lat:number) { const {x,z}=region.project(lon,lat); return grade(x,z); }
function gridPoint([x,z]: [number,number]) { return grade(origin.x+x,origin.z+z); }
const cross = (a:V3,b:V3) => Math.hypot(a[0]-b[0],a[2]-b[2]);
function sample(points: V3[]): V3[] {
  const result = [points[0]];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], count=Math.ceil(cross(a,b)/65);
    for (let j=1;j<count;j++) result.push(grade(a[0]+(b[0]-a[0])*j/count,a[2]+(b[2]-a[2])*j/count));
    result.push(b);
  }
  return result;
}

export function districtRoads(): Road[] {
  const paths: Road[] = study.streets.map(street => ({
    id: "bin-horton-"+street.id, name: street.id.startsWith("avenue") ? "Horton study · avenue" : "Horton study · cross street",
    points: [gridPoint(street.from), gridPoint(street.to)], width: gridWidth, elevated: false,
  }));
  function road(key:string, name:string, points:V3[], width:number) {
    paths.push({id:"bin-"+key, name, points:sample(points), width, elevated:false});
  }
  const east = study.streets.find(s=>s.id==="cross-1-1")!;
  const southeast = study.streets.find(s=>s.id==="cross-2-1")!;
  road("downtown-feeder","East Village · regional freeway approach",[
    gridPoint(east.to),at(-117.1519,32.7126),at(...motorwayNodes.downtown),
  ],10);
  road("barrio-approach","Barrio Logan · neighborhood approach",[
    gridPoint(southeast.to),at(-117.1547,32.7046),at(-117.1499,32.7014),at(-117.1433,32.6991),at(-117.1392,32.6969),
  ],9);
  const hillcrest=at(-117.1603,32.7480), northPark=at(-117.1300,32.7485);
  road("hillcrest-approach","Hillcrest · Washington Street approach",[
    at(-117.17995,32.7412),at(-117.1790,32.7431),at(-117.1772,32.7453),
    at(-117.1747,32.7491),at(-117.1710,32.7501),at(-117.1603,32.7501),hillcrest,
  ],10);
  road("university-avenue","University Avenue · Hillcrest to North Park",[
    hillcrest,at(-117.1524,32.7482),at(-117.1461,32.7485),northPark,
  ],10.8);
  road("mid-city","University Avenue · North Park to City Heights",[
    northPark,at(-117.1193,32.7485),at(-117.1118,32.7493),at(-117.1013,32.7495),
  ],10.8);
  road("el-cajon-link","30th Street · El Cajon Boulevard approach",[
    northPark,at(-117.1300,32.7522),at(-117.1301,32.7552),
  ],8);
  const palmWest = at(-117.1307,32.5836);
  const seawalk = grade(pierAnchor.x+7,pierAnchor.z);
  road("ib-palm","Imperial Beach · Palm Avenue approach",[
    at(...motorwayNodes.palm),at(-117.0890,32.5835),at(-117.0938,32.5837),
    at(-117.1136,32.5837),at(-117.1227,32.5839),palmWest,
  ],11);
  road("ib-seacoast","Imperial Beach · Seacoast Drive",[
    palmWest,at(-117.1310,32.5817),seawalk,
  ],8);
  const centro = bajaCorridors.find(c=>c.id==="zona-rio-boulevard")!.sections[0].points[0];
  road("centro-frontage","Zona Centro · Avenida Revolución approach",[
    at(...centro),at(-117.0326,32.5326),at(-117.0367,32.5332),at(-117.0377,32.5310),
  ],9);
  return paths;
}

function model(id:string, key:string, name:string, at:V3, yaw=0) {
  const piece=pieceById(key);
  if (!piece) throw Error("Unknown regional catalog piece "+key);
  return makePieceObject(piece,id,name,at,yaw);
}

// Separating-axis test of two oriented rectangles. Streets are tested as
// their full-width segment footprints, including space at junction mouths.
function overlaps(a:Footprint,b:Footprint, margin:number) {
  const ac=Math.cos(a.yaw/degrees),as=Math.sin(a.yaw/degrees);
  const bc=Math.cos(b.yaw/degrees),bs=Math.sin(b.yaw/degrees);
  const dx=b.x-a.x, dz=b.z-a.z;
  for(const [ux,uz] of [[ac,-as],[as,ac],[bc,-bs],[bs,bc]]){
    const extent=(Math.abs(ux*ac-uz*as)*a.w+Math.abs(ux*as+uz*ac)*a.d+
      Math.abs(ux*bc-uz*bs)*b.w+Math.abs(ux*bs+uz*bc)*b.d)/2;
    if(Math.abs(dx*ux+dz*uz) >= extent+margin) return false;
  }
  return true;
}
function streetSites(roads:RoadShape[]):Footprint[] {
  return roads.flatMap(r=>r.points.slice(1).map((b,i)=>{
    const a=r.points[i];
    return {x:(a[0]+b[0])/2,z:(a[2]+b[2])/2,w:r.width,d:cross(a,b)+r.width,
      yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*degrees};
  }));
}
function walk(id:string,a:V3,b:V3,side:number,width:number) {
  const length=cross(a,b), dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
  const curb=side*(width/2+1.1), run=length-width-.5, slope=(b[1]-a[1])/length;
  const h=Math.max(.35,Math.abs(run*slope)/3.8);
  const sidewalk=colliderBox(id,"sidewalk",[(a[0]+b[0])/2+dz*curb,(a[1]+b[1])/2+.095-h,(a[2]+b[2])/2-dx*curb],
    [run,h,2.2],"#b8afa2",-Math.atan2(dz,dx)*degrees);
  sidewalk.name="Downtown · parcel sidewalk";
  sidewalk.parts[0].rise=run*slope/h;
  return sidewalk;
}
function pier(shore:V3, surface:Ground) {
  const length=imperialBeachPier.length, endX=shore[0]-length, y=shore[1]+.06;
  const deck=colliderBox("bin-ib-wood-pier","pier",[shore[0]-length/2,y-.35,shore[2]],[length,1,4],"#a78662");
  deck.name="Imperial Beach · timber pier"; deck.parts[0].position[1]=.175;deck.parts[0].size[1]=.35;
  for(const side of [-1,1]){
    deck.parts.push({shape:"box",position:[0,1.24,side*.48],size:[1,.13,.065],solid:true,color:"#8c6c4b"});
    deck.parts.push({shape:"box",position:[0,.74,side*.48],size:[1,.1,.05],solid:false,color:"#9d805e"});
  }
  const items=[deck];
  for(let i=0;i<10;i++){
    const x=endX+length*(i+.5)/10, bed=Math.min(y-.4,surface(x,shore[2]));
    const deep=y-bed+.95;
    const pair=colliderBox("bin-ib-piles-"+i,"pier-pile",[x,bed-.1,shore[2]],[.32,deep,4],"#765941");
    pair.name="Imperial Beach · timber bent";
    pair.parts=[-1,1].map(s=>({shape:"box",position:[0,.5,s*.48],size:[1,1,.08],solid:true}));
    items.push(pair);
  }
  return items;
}

export function districtObjects(land:LayoutObject[], roads:RoadShape[]):LayoutObject[] {
  const paths=districtRoads(), objects:LayoutObject[]=[];
  for(const p of paths){
    for(let i=1;i<p.points.length;i++){
      const a=p.points[i-1],b=p.points[i], id=p.id+"-"+(i-1);
      // makeDeck includes shoulders outside its marked lane width.
      const deck=makeDeck(id,a,b,(p.width-2)*Math.cos(Math.PI/6));
      deck.name=p.name; objects.push(deck);
      if (p.id.startsWith("bin-horton")) for(const side of [-1,1]) objects.push(walk(id+"-walk-"+(side+1),a,b,side,p.width));
    }
  }
  const surveyAnchors=[origin,pierAnchor,...["sd-barrio-logan","sd-hillcrest","sd-north-park","sd-otay-mesa"].map(id=>{
    const {lon,lat}=sanDiegoDistricts.find(d=>d.id===id)!;return region.project(lon,lat);
  }),...bajaDistricts.filter(d=>d.id==="zona-rio"||d.id==="zona-centro").map(d=>region.project(...d.point))];
  // Index only tiles touching a built example. The Baja terrain extends far
  // beyond these parcels; indexing the entire region here wastes memory.
  const terrain=landSurvey(land.filter(o=>o.terrain&&surveyAnchors.some(({x,z})=>
    Math.abs(o.position[0]-x)<o.size[0]/2+175&&Math.abs(o.position[2]-z)<o.size[2]/2+175)));
  const surface:Ground=(x,z)=>terrain(x,z)??ground(x,z);
  const occupied=streetSites(roads);
  occupied.push(...regionalAirportSites(region.project).map(s=>({
    x:s.x,z:s.z,w:240,d:s.length+14,yaw:s.yaw,
  })));
  function place(id:string,asset:string,name:string,x:number,z:number,yaw:number,span:number,depth:number) {
    const o=model(id,"prefab-tricities-"+asset,name,[x,0,z],yaw);
    const scale=Math.min(1,span/o.size[0],depth/o.size[2]);
    o.size=o.size.map(n=>n*scale) as V3;
    const site={x,z,w:o.size[0],d:o.size[2],yaw};
    if (waterAt(x,z)||occupied.some(other=>overlaps(site,other,.45)))return false;
    const levels=terrain.footprint(x,z,site.w,site.d,yaw);
    let high=levels?.high??surface(x,z),low=levels?.low??high;
    for(const u of [-.5,.5]) for(const v of [-.5,.5]) {
      const a=yaw/degrees, px=x+u*site.w*Math.cos(a)+v*site.d*Math.sin(a),pz=z-u*site.w*Math.sin(a)+v*site.d*Math.cos(a);
      if(waterAt(px,pz))return false;
      const y=surface(px,pz);high=Math.max(high,y);low=Math.min(low,y);
    }
    if(high-low>4.8)return false;
    const h=high-low+.15;
    const footing=colliderBox(id+"-pad","parcel-foundation",[x,low-.15,z],[site.w,h,site.d],"#9f9484",yaw);
    footing.name=name+" · foundation";o.position[1]=high;
    objects.push(footing,o);occupied.push(site);return true;
  }
  const shops=["shop-03b-3x2-level-1","cafe","arcade","tower","bookstore","corneroffice","retailtower","comedy"];
  // Join adjacent pairs of narrow lots for larger commercial buildings.
  // Their outside edges still follow the twelve-lot historic plat.
  for(const [i,p] of study.parcels.entries()){
    if(i%2)continue;
    const q=study.parcels[i+1], side=p.frontage==="east"?1:-1;
    place("bin-horton-shop-"+i,shops[(Math.floor(i/2)*3+Math.floor(i/12))%shops.length],
      "Horton study · street frontage",origin.x+p.x,origin.z+(p.z+q.z)/2,side*90,p.depth*2-1.3,p.width-1.5);
  }
  const center=gridPoint([0,0]);
  for(const [i,arm] of ([[0,-1],[1,0],[0,1],[-1,0]] as [number,number][]).entries()){
    const controls=controlFixture(arm,gridWidth,gridWidth+8,"signal");
    const yaw=Math.atan2(arm[0],arm[1])*degrees;
    // The published signal post has a 2.36 m mast. Its matching head hangs
    // on that mast rather than at the nominal long-arm design position.
    const {base}=controls, right=[arm[1],-arm[0]];
    const x=center[0]+base[0],z=center[2]+base[1],y=center[1]+.09;
    objects.push(model("bin-horton-signal-post-"+i,"downtown-signal-post","Downtown · traffic signal",[x,y,z],yaw+90));
    objects.push(model("bin-horton-signal-head-"+i,"downtown-signal-head","Downtown · signal head",
      [x-right[0]*1.75,y+5.55,z-right[1]*1.75],yaw+90));
  }
  const shore=paths.find(r=>r.id==="bin-ib-seacoast")!.points.at(-1)!;
  objects.push(...pier(shore,surface));
  // Deterministic local offsets represent street frontage in each district.
  // The road and runway clearance tests apply to secondary sites as well.
  const clusters = [
    {id:"sd-imperial-beach",name:"Imperial Beach",assets:["cafe","ridge-bungalow","backwater-burger"],yaw:-90,side:1},
    {id:"sd-barrio-logan",name:"Barrio Logan",assets:["industrial-brick-commercial","industrial-dockside-works"],yaw:35,side:0},
    {id:"sd-hillcrest",name:"Hillcrest",assets:["cafe","shop-03b-3x2-level-1","suburbs-market-row"],yaw:0,side:0},
    {id:"sd-north-park",name:"North Park",assets:["comedy","bookstore","arcade"],yaw:180,side:0},
    {id:"sd-otay-mesa",name:"Otay Mesa",assets:["freight-warehouse","industrial-freight-court"],yaw:90,side:0},
    {id:"zona-rio",name:"Zona Río",assets:["office","corneroffice","ridge-library"],yaw:-35,side:0},
    {id:"zona-centro",name:"Zona Centro",assets:["suburbs-market-row","comedy","cafe"],yaw:20,side:0},
  ];
  for(const cluster of clusters) {
    const sd=sanDiegoDistricts.find(d=>d.id===cluster.id);
    const location=sd?region.project(sd.lon,sd.lat):region.project(...bajaDistricts.find(d=>d.id===cluster.id)!.point);
    for(const [i,asset] of cluster.assets.entries()){
      const a=cluster.yaw/degrees, along=(i-(cluster.assets.length-1)/2)*25;
      for (const offset of [-20,20,-36,36,-55,55]) {
        const x=location.x+Math.cos(a)*along+Math.sin(a)*offset,z=location.z-Math.sin(a)*along+Math.cos(a)*offset;
        if(cluster.side===1&&x<location.x+8)continue;
        if(place("bin-"+cluster.id+"-front-"+i,asset,cluster.name+" · "+pieceById("prefab-tricities-"+asset)!.label,
          x,z,cluster.yaw+(offset>0?180:0),23,26))break;
      }
    }
  }
  return objects;
}
