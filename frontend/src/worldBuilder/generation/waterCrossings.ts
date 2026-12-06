import { emptyLayout, parseLayout, pieceById, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";
import { coastalTerrain } from "./coastalTerrain.ts";
import { colliderBox } from "./excavation.ts";
import { floorOverlap } from "./excavationProfile.ts";
import { paintHighway } from "./lakeAster.ts";
import { livePieceLimit } from "./landscapePlacement.ts";
import { checkLiveDistrict } from "./liveDistrict.ts";

import { crossingHills } from "./crossingHills.ts";
import { crossingMarina } from "./crossingMarina.ts";
import { crossingShore, type Shoreline } from "./crossingShore.ts";

export type CrossingRecipe = {
  shore?: Shoreline;
  depth: 54 | 72;
  airDraft: 41 | 60;
  grade: 6 | 8 | 10;
  start: "Lift" | "Overpass" | "Tunnel";
};
export const crossingDefault:CrossingRecipe = {depth:54, airDraft:41, grade:8, start:"Lift", shore:"Marina"};
const waterY=-8, bank=32, portal=60, headroom=5.95, roof=1.2, cover=3, girders=2.5, reserve=4;
const zFor={Lift:0, Overpass:-420, Tunnel:420};
const clear=9, outer=2+clear/Math.cos(Math.PI/6);
type Items=LayoutObject[];

function channel(depth:number) {
  const items:Items=[];
  function tile(x:number,z:number,w:number,d:number) {
    const id="crossing-water-"+items.length;
    items.push(colliderBox(id,"coastal-water-visual",[x,waterY-.04,z],[w,.04,d],"#24616b",0,false),
      colliderBox("bed-"+id,"harbor-seabed",[x,waterY-depth-1,z],[w,1,d],"#465651"));
  }
  for(const z of [-600,-200,200,600])tile(0,z,bank*2,400);
  for(const side of [-1,1])for(const end of [-1,1])tile(side*(bank+110),end*680,220,240);
  coastalTerrain(items);
  for(const [i,team] of ["red","blue"].entries())
    items.push(colliderBox("naval-berth-"+team,"naval-berth",[0,waterY,i?620:-620],[12,.04,24],"#52747b",i*180,false));
  return items;
}

// Integrate a trapezoidal grade profile. Ease onto and off the constant grade
// over the first and last 80 m so a longer approach never steepens a crest.
function slope(height:number, grade:number) {
  const ease=80, run=Math.ceil(Math.abs(height)*100/grade/10)*10+ease;
  const at=(s:number)=>height*(s<ease ? s*s/(2*ease) : s>run-ease
    ? run-ease-(run-s)**2/(2*ease) : s-ease/2)/(run-ease);
  return {run,at};
}

export function crossingProfile(recipe:CrossingRecipe) {
  const {depth,airDraft,grade,start}=recipe;
  if(![54,72].includes(depth)||![41,60].includes(airDraft)||![6,8,10].includes(grade)||!Object.hasOwn(zFor,start))
    throw Error("Choose a crossing, vessel height, water depth and ramp grade.");
  const water=channel(depth);
  // Use the final collision geometry, including bed thickness and any depth
  // normalization. The clearance plane is the lowest girder, not the asphalt.
  const bed=Math.min(...water.filter(o=>o.piece==="harbor-seabed").map(o=>o.position[1]));
  const sea=Math.max(...water.filter(o=>o.piece==="coastal-water-visual").map(o=>o.position[1]+o.size[1]));
  const floor=bed-cover-roof-headroom, deck=sea+airDraft+reserve+girders;
  const up=slope(deck,grade), down=slope(floor,grade);
  const half=portal+Math.max(up.run,down.run)+54;
  return {water,sea,bed,floor,deck,up,down,half,cover,clearance:deck-girders-sea,portal};
}

function runs(from:number,to:number,max:number,add:(a:number,b:number)=>void) {
  const n=Math.ceil((to-from)/max);
  for(let i=0;i<n;i++)add(from+(to-from)*i/n,from+(to-from)*(i+1)/n);
}

function road(items:Items,id:string,z:number,a:number,b:number,ya=0,yb=0) {
  const length=b-a, dy=yb-ya, span=length+floorOverlap(clear);
  const height=Math.max(.5,Math.abs(dy)/3.9);
  const slab=colliderBox("crossing-"+id,"excavated-road",[(a+b)/2,(ya+yb)/2-.5,z],
    dy?[span,height,outer]:[outer,height,span],"#424749",dy?0:90);
  // Keep the normal excavation editing envelope and lane sockets. Butt the
  // straight solids together exactly so opposing grades never form a lip.
  const part=slab.parts[0];
  part.size[dy?0:2]=length/span;
  part.size[1]=.5/height;
  part.position[1]=part.size[1]/2;
  if(dy)part.rise=dy/height;
  paintHighway(slab);
  for(const paint of slab.parts.slice(1)){
    paint.size[dy?0:2]=length/span;
    if(dy)paint.rise=part.rise;
  }
  items.push(slab);
}

function prop(items:Items,id:string,piece:string,position:V3,yaw:number) {
  const p=pieceById(piece)!;
  items.push({id:"crossing-"+id,piece,name:p.label,position,yaw,size:[...p.size],color:p.color,
    locked:false,solid:p.solid!==false,parts:structuredClone(p.parts)});
}

type Profile=ReturnType<typeof crossingProfile>;
function banks({half,bed,floor}:Pick<Profile,"half"|"bed"|"floor">,open:boolean) {
  const items:Items=[];
  function land(side:number,from:number,to:number,near:number,far:number,bottom=bed) {
    if(from===bank && !open){
      // Carry the original foundation up to the toe of the new waterfront,
      // including over the capped bore. Keep the shipping boundary fixed.
      items.push(colliderBox("crossing-footing-"+items.length,"quay-footing",
        [side*(bank+3),bottom,(near+far)/2],[6,-9-bottom,far-near],"#605e55"));
      from+=6;
    }
    runs(from,to,450,(a,b)=>items.push(colliderBox("crossing-bank-"+items.length,"crossing-bank",
      [side*(a+b)/2,bottom,(near+far)/2],[b-a,-.16-bottom,far-near],"#63765a")));
  }
  for(const side of [-1,1]){
    const edge=half+56;
    land(side,bank+220,edge,-800,-560);
    land(side,bank+220,edge,560,800);
    land(side,bank,edge,-560,-100);
    land(side,bank,edge,-100,360);
    land(side,bank,edge,360,412);
    land(side,bank,edge,428,560);
    // Leave the trench open. Only the capped part carries soil up to the quay.
    land(side,bank,portal,412,428,floor+headroom+roof);
    land(side,half-54,edge,412,428);
    if(open)for(const z of [-330,-190,-50,50,190,330,490]){
      prop(items,"lamp-"+items.length,"harbor-lamp",[side*39,-.16,z],side*90);
      items.push(colliderBox("crossing-pine-"+items.length,"scenic-pine",[side*48,-.16,z],[4,11,4],"#315645",z,false));
    }
  }
  return items;
}

function drawbridge({half}:Profile) {
  const items:Items=[];
  for(const side of [-1,1]){
    const leaf=colliderBox("crossing-lift-"+side,"canal-lift",[side*bank,0,0],[bank,.6,20],"#454c52",side<0?0:180);
    leaf.parts[0].position=[.5,-.5,0];
    items.push(leaf);
    prop(items,"lever-"+side,"bridge-lever",[side*(bank+1),0,10],side*90);
    for(const sign of [-1,1])items.push(colliderBox("crossing-abutment-"+side+"-"+sign,"bridge-abutment",
      [side*(bank+10),-.6,sign*8.1],[20,.6,3.8],"#a7a49d"));
    // Leave a legal return loop before each stop signal. The lane planner
    // excludes U-turns, so a closed pair of leaves would otherwise strand
    // anyone already approaching the water.
    for(const [from,to] of [[bank,54],[66,88],[100,half-6]])
      runs(from,to,400,(a,b)=>road(items,"quay-"+items.length,0,side<0?-b:a,side<0?-a:b));
    for(const x of [60*side,94*side]){
      for(const z of [0,-34*side])items.push(colliderBox("crossing-square-"+items.length,"intersection",[x,-.5,z],[12,.5,12],"#424749"));
      const turn=colliderBox("crossing-turnback-"+items.length,"road",[x,-.5,-17*side],[12,.5,22],"#424749");
      paintHighway(turn);
      items.push(turn);
    }
    road(items,"return-"+items.length,-34*side,77*side-11,77*side+11);
    for(const n of [-1,1])items.push(colliderBox("crossing-tree-"+items.length,"scenic-pine",
      [77*side+n*5,-.16,-17*side],[5,12+n,5],"#395e42",n*30,false));
  }
  return items;
}

function approach(items:Items,p:Profile,high:boolean) {
  const {run,at}=high?p.up:p.down, z=high?zFor.Overpass:zFor.Tunnel;
  const outerX=portal+run;
  for(const side of [-1,1]){
    let covered=false;
    const segment=(a:number,b:number)=>{
      const x=side*(outerX-(a+b)/2), ya=at(a),yb=at(b), len=b-a;
      const key=(high?"rise-":"cut-")+items.length;
      road(items,key,z,x-len/2,x+len/2,side<0?ya:yb,side<0?yb:ya);
      if(high){
        if(ya>2.6)items.push(colliderBox("crossing-pier-"+key,"viaduct-pier",
          [side*(outerX-a),-.2,z],[2.4,ya-.3,8.6],"#b1ada4"));
        for(const sign of [-1,1]){
          const beam=colliderBox("crossing-edge-"+key+"-"+sign,"bridge-parapet",
            [x,(ya+yb)/2-1.5,z+sign*5.8],[len,2.5,.55],"#b8b5a9");
          beam.parts[0].rise=side*(ya-yb)/2.5;
          items.push(beam);
        }
      }else{
        // Once the roadway is deep enough, close the trench inland. The
        // roof shears with the slab, preserving headroom through the eases.
        if(ya<=-10){
          const ceiling=colliderBox("crossing-lid-"+key,"excavated-tunnel-roof",
            [x,(ya+yb)/2+headroom,z],[len,roof,16],"#828787");
          ceiling.parts[0].rise=side*(ya-yb)/roof;
          items.push(ceiling);
          const backfill=ya+headroom+roof;
          items.push(colliderBox("crossing-fill-"+key,"crossing-bank",[x,backfill,z],[len,-.16-backfill,16],"#63765a"));
          const count=Math.ceil(len/12);
          for(let j=0;j<count;j++){
            const t=(j+.5)/count;
            items.push(colliderBox("crossing-guide-"+key+"-"+j,"pass-light",
              [side*(outerX-a-len*t),ya+(yb-ya)*t+headroom-.24,z],[.42,.12,6],"#ffedce",0,false));
          }
          if(!covered){
            const mouth=side*(outerX-a);
            const fascia=colliderBox("crossing-portal-"+side,"portal-beam",
              [mouth,ya+headroom,z],[1.4,-ya-headroom+.8,16],"#a3aaa9");
            const h=fascia.size[1];
            for(const sign of [-1,1]){
              items.push(colliderBox("crossing-column-"+side+"-"+sign,"portal-column",
                [mouth,ya-.4,z+sign*6.65],[2,headroom+.4,1.6],"#536a70"));
              fascia.parts.push({shape:"box",position:[side*.54,1.1/h,sign*.15],size:[.1,.62/h,.075],color:"#25393e",solid:false},
                {shape:"box",position:[side*.61,1.1/h,sign*.15],size:[.06,.28/h,.036],color:"#65e1ae",solid:false});
            }
            for(const [bottom,height,color] of [[0,.32,"#e8b65a"],[.32,.32,"#245b62"],[h-.48,.48,"#405965"]] as const)
              fascia.parts.push({shape:"box",position:[side*.51,(bottom+height/2)/h,0],size:[.04,height/h,1],color,solid:false});
            items.push(fascia);
            covered=true;
          }
        }
        const base=Math.min(ya,yb)-.6;
        for(const sign of [-1,1]){
          const wall=colliderBox("crossing-edge-"+key+"-"+sign,"tunnel-wall",[x,base,z+sign*7],[len,(covered?-.16:1)-base,2],"#a4a59f");
          // A contrasting guide stripe tracks the floor deep into the cut.
          const h=wall.size[1];
          wall.parts.push({shape:"box",position:[0,((ya+yb)/2+.7-base)/h,-sign*.5],size:[1,.34/h,.06],
            color:"#277582",solid:false,rise:side*(ya-yb)/h});
          items.push(wall);
        }
      }
    };
    runs(0,80,10,segment);
    runs(80,run-80,38,segment);
    runs(run-80,run,10,segment);
    runs(outerX,p.half-6,400,(a,b)=>road(items,(high?"high-":"low-")+items.length,z,side<0?-b:a,side<0?-a:b));
  }
}

function overpass(p:Profile) {
  const items:Items=[], z=zFor.Overpass, y=p.deck;
  for(let i=0;i<10;i++)road(items,"deck-"+i,z,-portal+i*12,-portal+(i+1)*12,y,y);
  for(const side of [-1,1]){
    items.push(colliderBox("crossing-pier-end-"+side,"viaduct-pier",[side*portal,-.2,z],[3,y-.3,10],"#aaa595"),
      colliderBox("crossing-girder-"+side,"bridge-girder",[0,y-girders,z+side*4.4],[portal*2,girders-.5,.9],"#455864"),
      colliderBox("crossing-rail-"+side,"bridge-parapet",[0,y-1.5,z+side*5.8],[portal*2,2.5,.55],"#b8b5a9"));
  }
  approach(items,p,true);
  return items;
}

function tunnel(p:Profile) {
  const items:Items=[], z=zFor.Tunnel, y=p.floor;
  road(items,"bore",z,-portal,portal,y,y);
  items.push(colliderBox("crossing-cover","excavated-tunnel-roof",[0,y+headroom,z],[16,roof,portal*2],"#8b918e",90));
  for(const side of [-1,1]){
    items.push(colliderBox("crossing-wall-"+side,"tunnel-wall",[0,y-.6,z+side*7],[portal*2,headroom+.6,2],"#bfc2b8"),
      colliderBox("crossing-band-"+side,"tile-band",[0,y+.7,z+side*5.97],[portal*2,.34,.08],"#277582",0,false),
      colliderBox("crossing-lintel-"+side,"portal-beam",[side*portal,y+headroom,z],[2,2,16],"#275c68"),
      colliderBox("crossing-header-"+side,"portal-beam",[side*(portal+1),y+headroom+.1,z],[.08,.32,12],"#fac467",0,false));
    for(let i=0;i<15;i++)items.push(colliderBox("crossing-light-"+side+"-"+i,"pass-light",
      [-56+8*i,y+headroom-.2,z+side*3],[.5,.13,3.8],"#ffe7b9",0,false));
  }
  approach(items,p,false);
  return items;
}

function links({half}:Pick<Profile,"half">) {
  const items:Items=[];
  for(const x of [-half,half]){
    for(const z of Object.values(zFor))items.push(colliderBox("crossing-turn-"+items.length,"intersection",[x,-.5,z],[12,.5,12],"#424749"));
    for(const z of [-210,210]){
      const link=colliderBox("crossing-link-"+items.length,"road",[x,-.5,z],[12,.5,408],"#424749");
      paintHighway(link);
      items.push(link);
    }
  }
  return items;
}

// Extend the existing west junction around the tunnel entrance. A return
// loop lets navigation leave the marina without a U-turn on the promenade.
function marinaDrive(half:number) {
  const items:Items=[];
  function bend(x:number,z:number) {
    const o=colliderBox("crossing-wharf-turn-"+items.length,"intersection",[x,-.5,z],[12,.5,12],"#424749");
    o.name="Marina intersection";
    items.push(o);
  }
  function along(x:number,a:number,b:number) {
    const strip=colliderBox("crossing-wharf-road-"+items.length,"road",[x,-.5,(a+b)/2],[12,.5,b-a-12],"#424749");
    strip.name="Marina Drive";
    paintHighway(strip);
    items.push(strip);
  }
  function across(z:number,a:number,b:number) {
    runs(a+6,b-6,400,(u,v)=>road(items,"wharf-"+items.length,z,u,v));
  }
  along(-half,420,462);
  bend(-half,462);
  across(462,-half,-314);
  bend(-314,462);
  along(-314,462,608);
  for(const x of [-314,-282]){
    bend(x,608);bend(x,680);along(x,608,680);
  }
  for(const z of [608,680])across(z,-314,-282);
  for(let i=0;i<5;i++){
    const tree=colliderBox("quay-plaza-"+i,"street-tree",[-298,-.16,620+12*i],[6,9+i%3,6],"#4e7749",i*31,false);
    tree.name="Marina green";
    items.push(tree);
  }
  return items;
}

type District=readonly [string,string,Items];
function waterfront(profile:Pick<Profile,"half"|"bed"|"floor">,style:Shoreline):District[] {
  if(!["Marina","Wooded","Open"].includes(style))throw Error("Choose a shoreline.");
  const groups:District[]=[["shore","Banks and quays",banks(profile,style==="Open")]];
  if(style==="Open")return groups;
  const wild=style==="Wooded";
  groups.push(["waterfront",wild?"Rocky banks":"Harbor walk",crossingShore(wild)],
    ["headlands","Coastal ridges",crossingHills(profile.half,wild)]);
  if(!wild)groups.push(["marina","Marina Drive",[...marinaDrive(profile.half),...crossingMarina()]]);
  return groups;
}

const districtGroup=([id,name,items]:District)=>({id,name,kind:"district" as const,parentId:null,objectIds:items.map(o=>o.id)});

// Only thin newly generated ridge pines, starting farthest from any approach.
// Work before assigning group IDs so no removed trees leave dangling members.
function fitRidges(districts:readonly District[],half:number,retained=0) {
  const excess=districts.reduce((sum,[,,items])=>sum+items.length,retained)-livePieceLimit;
  if(excess<=0)return;
  const ridges=districts.find(([id])=>id==="headlands")?.[2];
  if(!ridges)return;
  const distance=({position:[x,,z]}:LayoutObject)=>
    Math.min(half-Math.abs(x),Math.abs(x)-bank,Math.abs(z),Math.abs(Math.abs(z)-420));
  const trees=ridges.filter(o=>o.piece==="scenic-pine" && !o.solid && !o.locked);
  const omit=new Set(trees.sort((a,b)=>distance(b)-distance(a)).slice(0,excess));
  ridges.splice(0,ridges.length,...ridges.filter(o=>!omit.has(o)));
}

function checkedCrossing(doc:WorldLayout) {
  checkLiveDistrict(doc,"Drawbridge, ship channel and underwater tunnel");
  return doc;
}

export function waterCrossings(recipe:CrossingRecipe=crossingDefault) {
  const p=crossingProfile(recipe);
  const districts=[
    ["channel","Navigation channel",p.water],...waterfront(p,recipe.shore??"Marina"),["lift","Drawbridge",drawbridge(p)],
    ["high","High crossing",overpass(p)],["low","Underwater crossing",tunnel(p)],["links","Bank roads",links(p)]
  ] as const;
  const spawns=(["red","blue"] as const).map((team,i)=>{
    const side=i?1:-1;
    return {id:"spawn-"+team+"-1",team,position:[side*(recipe.start==="Lift"?145:p.half-28),0,zFor[recipe.start]-side*2.25],yaw:-side*90};
  });
  fitRidges(districts,p.half);
  return checkedCrossing(parseLayout({...emptyLayout(COASTAL_MAP_ID),title:"Water Crossings · "+recipe.depth+" m",repeat:false,ground:false,spawns,
    objects:districts.flatMap(([, ,items])=>items),
    groups:districts.map(districtGroup)}));
}

// The upgrade only owns the original bank group. Preserve names, start points,
// all other districts and the exact physical road objects from the draft.
export function openCrossing(doc:WorldLayout) {
  const ids=new Set(doc.groups?.map(g=>g.id));
  return doc.map_id===COASTAL_MAP_ID && !doc.repeat && !doc.ground &&
    ["channel","shore","lift","high","low","links"].every(id=>ids.has(id)) &&
    !ids.has("waterfront") && doc.objects.some(o=>o.id==="crossing-cover");
}

export function landscapeCrossing(doc:WorldLayout,style:Shoreline) {
  if(!openCrossing(doc) || style==="Open")throw Error("Choose Marina or Wooded on an open Water Crossings project.");
  const objects=new Map(doc.objects.map(o=>[o.id,o]));
  const half=objects.get("crossing-turn-5")?.position[0];
  const floor=objects.get("crossing-bore")?.position[1];
  const bed=objects.get("bed-crossing-water-0")?.position[1];
  if(!half || half<500 || half>2000 || floor===undefined || bed===undefined)throw Error("Original crossing anchors are missing.");
  const profile={half,bed,floor:floor+.5};
  const group=doc.groups!.find(g=>g.id==="shore")!;
  const original=banks(profile,true);
  const same=(a:unknown,b:unknown):boolean=>{
    if(a===b)return true;
    if(!a || !b || typeof a!=="object" || typeof b!=="object")return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>same(Reflect.get(a,k),Reflect.get(b,k)));
  };
  const owned=new Set(group.objectIds);
  if(owned.size!==original.length || original.some(o=>!owned.has(o.id)||!same(o,objects.get(o.id))))
    throw Error("The original banks have edits. Create a separate project to keep them.");
  const depth=waterY-bed-1;
  if(![54,72].includes(depth) || ![6,8,10].some(g=>half===portal+slope(profile.floor,g).run+54) ||
    Math.abs(profile.floor-(bed-cover-roof-headroom))>.001 || channel(depth).some(o=>!same(o,objects.get(o.id))))
    throw Error("The water or tunnel has changed. Create a separate project.");
  if(style==="Marina" && links(profile).some(o=>!same(o,objects.get(o.id))))
    throw Error("The bank roads have edits. Create a separate project to connect Marina Drive.");
  const areas=waterfront(profile,style);
  fitRidges(areas,half,doc.objects.length-owned.size);
  const groups:NonNullable<WorldLayout["groups"]>=areas.map(districtGroup);
  groups[0]={...group,objectIds:groups[0].objectIds};
  return checkedCrossing(parseLayout({...doc,groups:doc.groups!.flatMap(g=>g.id==="shore"?groups:[g]),
    objects:[...doc.objects.filter(o=>!owned.has(o.id)),...areas.flatMap(([, ,items])=>items)]}));
}
