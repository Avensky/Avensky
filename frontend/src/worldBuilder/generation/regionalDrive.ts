import { pieceById, emptyLayout, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { airfieldCircuit } from "./airfieldCircuit.ts";
import { alpineCircuit, alpineStart } from "./alpineCircuit.ts";
import { downtownCircuit } from "./downtownCircuit.ts";
import { colliderBox } from "./excavation.ts";
import { fixtureDamage } from "./fixturePieces.ts";
import { lakeMap } from "./lakeAster.ts";
import { coastalTrails } from "./coastalTrails.ts";
import { passParking } from "./passParking.ts";
import { regionalViaduct, soundHills } from "./regionalViaduct.ts";
import { regionalPacking } from "./regionalPacking.ts";

export type RegionalStart="downtown"|"airfield"|"alpine";
export const airportZ=-760, ridgeX=-680, ridgeZ=283;
export const blockAt:V3=[-75,-.12,-354];
type District={id:string;name:string;items:LayoutObject[]};

// One parent lets an editor move the five building clusters and the optional
// local detail together. Leave the north/south avenue and cross street open.
function frontage() {
  const o=colliderBox("regional-block","district-block",[...blockAt],[200,70,120],"#637582");
  o.name="Exchange Avenue · model site";
  o.parts=[];
  for(const [left,right,near,far,h,color] of [
    [-93,-64,-58,-16,21,"#98786a"],[-62,-15,-58,-17,30,"#617782"],
    [0,39,-58,-18,58,"#526d79"],[42,65,-58,-17,35,"#a27a67"],
    [-93,-48,12,57,34,"#89695c"],[-48,-12,9,42,25,"#556e79"],
    [5,29,13,50,22,"#847363"],[30,64,12,56,39,"#6d8285"],
    [85,99,-53,1,21,"#998271"],[85,99,1,58,18,"#7d655a"],
  ] as const) o.parts.push({shape:"box",position:[(left+right)/400,h/140,(near+far)/240],
    size:[(right-left)/200,h/70,(far-near)/120],color,solid:true});
  return o;
}

function land(id:string,x0:number,x1:number,z0:number,z1:number) {
  return terrainPatch(id,"Roadside", [z0,z1].map(z=>[[x0,-.16,z],[x1,-.16,z]]),"#738263","terrain-grid","grass");
}

// Use the open faces on existing intersections. The outer 6 m on each end
// already belongs to the junction. The links have their own closure IDs.
function connect(id:string,a:LayoutObject,b:LayoutObject) {
  const [x,,z]=a.position,[u,,v]=b.position;
  if(a.piece!=="intersection" || b.piece!=="intersection" || (x!==u && z!==v))
    throw Error("Regional exits must face each other.");
  const length=Math.hypot(x-u,z-v)-12;
  const road=colliderBox(id,"road",[(x+u)/2,-.3,(z+v)/2],[12,.3,length],"#424749",x===u?0:90);
  road.name=x===u?"Exchange Avenue":"Ridge Parkway";
  for(const k of [-4.3,-.12,.12,4.3]) road.parts.push({shape:"box",solid:false,color:Math.abs(k)>1?"#ecece0":"#efb74a",
    position:[k/12,1.055,0],size:[.01,.06,1]});
  return road;
}

function downtown() {
  const city=downtownCircuit({seed:41,start:"grid",below:1});
  return city.objects.filter(o=>{
    const [x,,z]=o.position;
    // Leave open streets at grade. Preserve the barriers around the entire cut.
    if(o.id.startsWith("city-rail-")) return x>204 && z>=-85 && z<=257;
    if(o.id.startsWith("promenade-")) return false;
    if(o.id.startsWith("lot-civic-") && Math.abs(x)<o.size[0]/2+9) return false;
    if(o.id.startsWith("lot-hotels-") && Math.abs(z-62)<o.size[2]/2+9) return false;
    if(o.id.startsWith("sidewalk-civic-") || o.id.startsWith("sidewalk-hotels-")) return false;
    return true;
  });
}

function airfield() {
  const airport=airfieldCircuit({levels:3,start:"grid"});
  const ids=new Set(airport.groups!.filter(g=>g.id.startsWith("airfield-")).flatMap(g=>g.objectIds));
  return airport.objects.filter(o=>{
    if(!ids.has(o.id) || o.id==="quay-marina" || o.id==="airfield-wall" || o.id.startsWith("far-bank-")) return false;
    if(o.piece==="highway-guardrail") return o.position[2]>97 || o.position[0]>215;
    if(o.id.startsWith("skyline-") && Math.abs(o.position[0])<26) return false;
    if(o.id.startsWith("airfield-grass-") && Math.abs(o.position[0])<24) return false;
    return true;
  }).map(o=>{
    o.position=[-o.position[0],o.position[1],airportZ-o.position[2]];
    o.yaw+=180;
    return o;
  });
}

// Keep the road bench and its two shoulders. Reduce distant slopes with
// matching samples on each shared edge, leaving room for the coast and bays.
function regionalTerrain(o:LayoutObject) {
  const grid=o.terrain;
  if(!grid)return;
  const keep=o.id.startsWith("bend-")?[0,2,4,6,7,8,9,10,12,14,16]
    :o.id.startsWith("ridge-bank-")?[0,2,4,6,7,8,9,10,12,14,16,18,20,22,24,25]
    :o.id.startsWith("river-bank-")?[0,1,3,5,7]:null;
  if(!keep)return;
  grid.points=grid.points.filter((_,i)=>keep.includes(i%grid.columns));
  grid.columns=keep.length;
  for(const p of grid.points) {
    const x=o.position[0]+p[0]*o.size[0], z=o.position[2]+p[2]*o.size[2];
    if((Math.abs(z+221)<35 && x>-110) || (o.id==="bend--1-1" && x>-46 && x<85))
      p[1]=(-.36-o.position[1])/o.size[1];
  }
}

function garage(airfield:boolean) {
  return passParking(airfield?airportZ+116:0,2,true).map(o=>{
    o.id=(airfield?"air-":"ridge-")+o.id;
    if(o.piece==="parking-bay")o.name=(airfield?"Airfield · ":"Alpine · ")+o.name;
    if(!airfield){
      const [x,y,z]=o.position;
      o.position=[ridgeX-6+z,y,62-x];
      o.yaw+=90;
    }
    return o;
  });
}

function alpine() {
  const ridge=alpineCircuit({seed:41,biome:"forest",levels:1,flicker:false,openForest:true});
  const pit=new Set(ridge.groups!.find(g=>g.id==="garage")!.objectIds);
  return ridge.objects.filter(o=>{
    if(pit.has(o.id)) return o.id==="alpine-junction";
    if(o.id.startsWith("ridge-prop-")) return false;
    return !o.id.startsWith("river-rail-");
  }).map(o=>{
    regionalTerrain(o);
    o.position=[o.position[0]+ridgeX,o.position[1],o.position[2]+ridgeZ];
    return o;
  });
}

// Keep exact collision shapes and omit repeatable non-solid detail from the
// wire document. The scene restores nearby trim from the matching piece IDs.
function compact(o:LayoutObject) {
  if(o.piece==="excavated-road" && !o.id.startsWith("park-")) o.parts=o.parts.slice(0,1);
  if(o.piece==="city-building" || o.piece==="terminal-hall" || o.piece==="hangar" || o.piece==="office")
    o.parts=o.parts.filter(p=>p.solid!==false);
  if(o.piece==="highway-guardrail" && o.parts.length===1) {
    delete o.destruction;
    o.name="Guardrail";
  }
  for(const p of o.parts) {
    if(p.solid===true) delete p.solid;
    if(p.rise===0) delete p.rise;
  }
  return o;
}

export function regionalDrive(start:RegionalStart="downtown"):WorldLayout {
  const city=downtown(), port=airfield(), ridge=alpine();
  const junction=(items:LayoutObject[],id:string)=>items.find(o=>o.id===id)!;
  // Split the seawall at the western abutment. Its original coping
  // would otherwise cross both driving lanes at half a metre above grade.
  port.push(...garage(true),
    colliderBox("quay-marina-north","retaining-wall",[-261,-4,-816.5],[2,4.55,367],"#c2bbad"),
    colliderBox("quay-marina-south","retaining-wall",[-261,-4,-563.5],[2,4.55,111],"#c2bbad"));
  ridge.push(...garage(false));
  const summit=colliderBox("regional-summit","intersection",[ridgeX+12,-.3,62],[12,.3,12],"#424749");
  const terminal=colliderBox("regional-terminal","intersection",[0,-.3,airportZ+134],[12,.3,12],"#424749");
  const links=[
    summit,terminal,...regionalViaduct(summit,terminal),
    soundHills(summit,terminal),
    land("regional-land-bluff",-775,-510,-214,56),
    colliderBox("regional-west-water","coastal-water-visual",[-633,-1.59,-754],[282,.04,492],"#285d70",0,false),
    connect("regional-airport",junction(city,"downtown-junction"),terminal),
    connect("regional-ridge",junction(city,"downtown-road-151"),summit),
    frontage(),land("regional-land-air",-240,28,airportZ+252,-214),land("regional-land-ridge",ridgeX+170,-330,-214,186),
  ];
  for(const side of [-1,1]){
    const lamp=pieceById("lamp")!;
    links.push(colliderBox("exchange-walk-"+side,"sidewalk",[side*7.38,-.16,blockAt[2]],[2.7,.30,136],"#b6b2a7"));
    for(let i=0;i<6;i++) {
      const light=colliderBox("exchange-lamp-"+side+"-"+i,"lamp",[side*7,.14,blockAt[2]-55+i*22],
        [...lamp.size],lamp.color,side<0?0:180);
      light.parts=structuredClone(lamp.parts);
      light.destruction=fixtureDamage("lamp");
      links.push(light);
    }
  }
  const districts:District[]=[{id:"regional-city",name:"Downtown",items:city},{id:"regional-airfield",name:"Airfield",items:port},
    {id:"regional-alpine",name:"Alpine",items:ridge},{id:"regional-approaches",name:"Connecting roads",items:links},coastalTrails()];
  for(const d of districts)d.items=regionalPacking(d.items);
  const spawns=(["red","blue"] as const).map((team,i)=>{
    const position:V3=start==="downtown"?[-30-i*12,0,-119.84]:start==="airfield"?[30+i*12,0,airportZ+119.84]:alpineStart(i,ridgeX,ridgeZ);
    return {id:"spawn-"+team+"-1",team,position,yaw:start==="downtown"?90:start==="airfield"?-90:0};
  });
  if(!["downtown","airfield","alpine"].includes(start)) throw Error("Choose a regional start.");
  const source={...emptyLayout(COASTAL_MAP_ID),repeat:false,ground:false,title:"Regional Drive",spawns,objects:districts.flatMap(d=>d.items.map(compact)),
    groups:districts.map(({id,name,items})=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)}))};
  return parseLayout(JSON.parse(JSON.stringify(source,(_,v)=>typeof v==="number"?+v.toFixed(5):v)));
}

export function regionalMap(layout:WorldLayout) {
  return lakeMap(layout,"Downtown, Airfield and Alpine in one drive");
}
