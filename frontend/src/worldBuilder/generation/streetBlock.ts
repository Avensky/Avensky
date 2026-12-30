import { makePieceObject, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { approachPlan } from "../roads/approachPlan.ts";
import { curbParking, type CurbBay, type CurbMode } from "../roads/curbParking.ts";
import { curbReturn } from "../roads/curbReturn.ts";
import { roadProfile, type RoadProfile } from "../roads/roadProfiles.ts";
import { palmOptions, streetLaneKey, streetSection, streetStandards, type StreetLanes } from "../roads/streetSection.ts";
import { colliderBox } from "./excavation.ts";

export type StreetRecipe = {
  lanes: StreetLanes; left: CurbMode; right: CurbMode; bikes: boolean;
  join: "continuous" | "tee-left" | "tee-right" | "cross";
  control: "minor-stop" | "stop" | "signal";
  length: number; blocks: number; reserve: "none" | "driveway" | "bus";
};
const local:StreetRecipe={lanes:2,left:"parallel",right:"parallel",bikes:false,
  join:"cross",control:"stop",length:90,blocks:2,reserve:"none"};
export const streetPresets: {name:string; recipe:StreetRecipe}[]=[
  {name:"Neighborhood",recipe:local},
  {name:"Mixed storefronts",recipe:{...local,lanes:4,left:"diagonal",bikes:true,reserve:"driveway",control:"minor-stop"}},
  {name:"Angled parking",recipe:{...local,left:"diagonal",right:"diagonal",join:"tee-left"}},
  {name:"Palm Avenue",recipe:{...local,...palmOptions,length:115,control:"signal",reserve:"bus"}},
  {name:"Eight-lane boulevard",recipe:{...local,lanes:8,length:150,bikes:true,left:"none",right:"none",control:"signal"}},
];
function validate(o:StreetRecipe) {
  if(!o || !Number.isInteger(o.blocks) || o.blocks<1 || o.blocks>6 || !Number.isFinite(o.length) ||
      o.length<40 || o.length>180) throw Error("Use 1–6 blocks, each 40–180 metres long.");
  if(!["none","bus","driveway"].includes(o.reserve) || !["continuous","cross","tee-left","tee-right"].includes(o.join) ||
      !["stop","minor-stop","signal"].includes(o.control)) throw Error("Choose a junction, traffic control and curb reservation.");
}
const {walk,rise,radius}=streetStandards;
const asphalt="#44484a", concrete="#cbbeac", white="#ecebe1", green="#399879";
const sides=[-1,1] as const;

function parkingBay(bay:CurbBay, z:number, id:string) {
  const o=colliderBox(id,"parking-bay",[bay.x,.003,z+bay.z],[bay.width,.02,bay.length],white,bay.yaw,false);
  o.name=(bay.yaw%90===0?"Parallel":"Diagonal")+" parking "+id;
  o.parts=sides.map(s=>({shape:"box",position:[s*.49,.5,0],size:[.028,1,1],solid:false}));
  o.parts.push({shape:"box",position:[0,.5,.49],size:[1,1,.015],solid:false});
  if(bay.yaw%90===0)o.parts.push({shape:"box",position:[0,.5,-.49],size:[1,1,.015],solid:false});
  return o;
}

// Rotate the main arms onto local Z. Preserve the deck, crossing stripes,
// posts and control sockets, replacing stepped curbs with Palm returns.
function intersection(spec:RoadProfile,z:number,yaw:number,items:LayoutObject[],bikes:boolean) {
  const span=spec.piece.size[2]/2, edge=spec.width/2;
  const junction=makePieceObject(spec.piece,"joint-"+items.length,spec.piece.label,[0,-spec.pavement,z],yaw);
  junction.parts=junction.parts.filter(p=>p.color!=="#c5bfaf");
  items.push(junction);
  for(const sx of sides) {
    if(spec.arms.length===3 && sx!==(yaw===90?-1:1)) {
      items.push(colliderBox("walk-"+items.length,"sidewalk",[sx*(edge+walk/2),0,z],[walk,rise,2*span],concrete));
      continue;
    }
    for(const sz of sides) {
      const {arc}=curbReturn([edge*sz,0,edge*sx],[span*sz,0,edge*sx],[edge*sz,0,span*sx],walk,radius);
      const rows:V3[][]=arc.map(([u,,v,x,,y])=>[[v,0,z+u],[y,0,z+x]]);
      rows.unshift([[edge*sx,0,z+span*sz],[(edge+walk)*sx,0,z+span*sz]]);
      rows.push([[span*sx,0,z+edge*sz],[span*sx,0,z+(edge+walk)*sz]]);
      items.push(terrainPatch("corner-"+items.length,"Flush curved corner",rows,concrete));
    }
  }
  if(!bikes)return;
  for(const sx of sides) for(let a=-span+1;a<span-.8;a+=4) {
    const len=Math.min(1.8,span-a);
    const x=sx*(edge-spec.shoulder+streetStandards.buffer+streetStandards.bike/2);
    items.push(colliderBox("cycle-"+items.length,"lane-paint",[x,.007,z+a+len/2],
      [streetStandards.bike,.02,len],green,0,false));
  }
}

// Sidewalks flare with the apron and land flush at crossings.
function frontage(items:LayoutObject[],o:StreetRecipe,z:number,side:-1|1,index:number) {
  const section=streetSection(o), {mode,depth}=section.side(side);
  const length=o.length, half=length/2, start=z-half, end=z+half;
  const flare=depth?Math.max(6,depth*1.55):0;
  const setback=flare+1.5,edge=section.half;
  if(o.bikes) {
    for(const offset of [section.bikeInside,section.bikeOutside]) {
      items.push(colliderBox("bike-"+items.length,"lane-paint",[side*offset,.005,z],[.105,.02,length],white,0,false));
    }
  }
  if(depth) {
    const deck=colliderBox("apron-"+items.length,"garage-apron",[side*(edge+depth/2),-.34,z],
      [depth,.34,length],asphalt);
    deck.name="Parking apron";
    items.push(deck);
    const gap=o.reserve==="bus"?9:o.reserve==="driveway"?3.5:0;
    const bays=curbParking(mode,side,edge,-half+setback,half-setback,gap?[[-gap,gap]]:[]);
    for(const bay of bays) {
      // On a one-way block the opposite curb also faces the flow of traffic.
      if(!(side<0?section.forward:section.backward))bay.yaw=180-bay.yaw;
      items.push(parkingBay(bay,z,"bay-"+items.length));
    }
  }
  const open=o.join==="cross" || (side<0 ? o.join==="tee-left" : o.join==="tee-right");
  const before=index===0 || open, after=index===o.blocks-1 || open;
  const stations=[start,start+2.1,end-2.1,end];
  if(depth)stations.push(start+flare,end-flare);
  const rows=stations.sort((a,b)=>a-b).map(s=>{
    const d=Math.min(s-start,end-s);
    const x=edge+(depth?depth*Math.min(1,d/flare):0);
    const y=rise*Math.min(1,before?(s-start)/2.1:1,after?(end-s)/2.1:1);
    return [[side*x,y,s],[side*(x+walk),y,s]] as V3[];
  });
  items.push(terrainPatch("walk-"+items.length,"Sidewalk and curb ramps",rows,concrete));
}

type StreetInput = StreetRecipe | Pick<StreetRecipe,"lanes">;
// A counts-only input inherits the editor's neighborhood defaults. A damaged
// full recipe still fails validation rather than silently changing features.
export function streetRecipe(input:StreetInput):StreetRecipe {
  if(input && "lanes" in input && Object.keys(input).length===1)return {...local,lanes:input.lanes};
  if(!input || !("blocks" in input))throw Error("Choose the lane counts or provide a full street recipe.");
  return input;
}

export function buildStreetBlock(input:StreetInput) {
  const o=streetRecipe(input);
  validate(o);
  const section=streetSection(o);
  const spec=roadProfile("section-street-"+streetLaneKey(o.lanes)+(o.bikes?"-cycle":""))!;
  const junction=o.join==="continuous" || o.blocks===1?null:
    approachPlan({north:+(o.join!=="tee-right"),south:+(o.join!=="tee-left")},o.lanes,o.control,o.bikes).profile;
  const gap=junction?.piece.size[2]??0;
  const length=o.blocks*o.length+(o.blocks-1)*gap;
  const objects:LayoutObject[]=[];
  for(let i=0;i<o.blocks;i++) {
    const z=-length/2+o.length/2+i*(o.length+gap);
    const street=makePieceObject(spec.piece,"road-"+i,"Street block "+(i+1),[0,-spec.pavement,z],0);
    // Stretch the slab and edge paint, never the lane dash period.
    const dashes=street.parts.filter(p=>p.color==="#e9e8de" && p.size[2]<1);
    street.parts=street.parts.filter(p=>!dashes.includes(p));
    for(const x of new Set(dashes.map(p=>p.position[0]))) {
      const stripe=dashes.find(p=>p.position[0]===x)!;
      for(let t=2;t<=o.length-1.6;t+=9)
        street.parts.push({...stripe,position:[x,stripe.position[1],t/o.length-.5],
          size:[stripe.size[0],stripe.size[1],3.2/o.length]});
    }
    street.size[2]=o.length;
    objects.push(street);
    for(const side of sides)frontage(objects,o,z,side,i);
    if(junction && i<o.blocks-1)intersection(junction,z+(o.length+gap)/2,o.join==="tee-right"?-90:90,objects,o.bikes);
  }
  const spaces=objects.filter(o=>o.piece==="parking-bay").length;
  const counts=section.forward===section.backward?String(section.lanes):section.forward+" + "+section.backward;
  const name=counts+" lanes · "+o.blocks+(o.blocks===1?" block":" blocks");
  const use=o.bikes?"Bike lanes and sidewalks on both sides.":"Sidewalks on both sides.";
  return {objects,name,use,width:section.width,length,spaces,prefix:"street-block",sourceId:null};
}
