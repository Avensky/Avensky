import { harborPassengerLiner, passengerLinerDraft } from "./harborPassengerLiner.ts";
import profiles from "../../../../avenlab-server/src/assets/staging-air-water-controls.json" with {type:"json"};
import marina from "../../../../avenlab-server/src/assets/staging-marina-layout.json" with {type:"json"};
import { registeredMarinaMoorings } from "../../vehicles/marinaCollection.ts";
import { degrees, makePieceObject, pieceById, type LayoutObject, type LayoutPart, type V3 } from "../document/layoutDocument.ts";

export const cargoQuayFreeboard = 2.3;

export const harborFleets = {
  "cruise-terminal":["stage-celebrity-cruise","harbor-liner"],
  "cargo-terminal":["stage-container-ship"],
  "fishing-harbor":["stage-boa-activity-trawler","stage-fishing-boat-fbx","stage-fishing-boat-glb"],
  "superyacht-quay":["stage-marina-stepped-glass-superyacht","stage-yacht","stage-frickies-yacht","stage-marina-flybridge-cruiser"],
} as const;

const profilesById = new Map(profiles.filter(p => p.motion === "boat").map(p => [p.id, p]));
const moorings = [...marina.mooredObjects, ...registeredMarinaMoorings];

export function harborVesselFit(id: string) {
  const model = pieceById(id);
  const profile = id===harborPassengerLiner.id
    ? {dimensions:harborPassengerLiner.size, draft:passengerLinerDraft, modelYaw:0}
    : profilesById.get(id);
  if (!profile || !model) throw Error("Missing registered harbor vessel " + id);
  const across = Math.abs(profile.modelYaw) === 90;
  return {profile, model, length:model.size[across ? 0 : 2], beam:model.size[across ? 2 : 0]};
}

// These three catalog models have no authored mooring collision. Make the lower
// hull to the registered gameplay beam. In particular the cruise and trawler
// exports include projections well outside their gameplay hulls.
function workshipParts(id: string, fit: ReturnType<typeof harborVesselFit>): LayoutPart[] {
  const {profile:{dimensions:[beam,height,length],draft,modelYaw}, model:{size}} = fit;
  const cruise = id === "stage-celebrity-cruise", freight = id === "stage-container-ship";
  if (!cruise && !freight && id !== "stage-boa-activity-trawler") throw Error("No mooring fit for " + id);
  const angle = -modelYaw * Math.PI / 180, c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));
  const parts: LayoutPart[] = [];
  const section = (x:number,y:number,z:number,w:number,h:number,l:number,color:string,solid=false) => {
    const normalized = (p:V3) => p.map((v,i) => Number((v/size[i]).toFixed(6))) as V3;
    parts.push({shape:"box", position:normalized([c*x+s*z,y,-s*x+c*z]),
      size:normalized([Math.abs(c)*w+Math.abs(s)*l,h,Math.abs(s)*w+Math.abs(c)*l]),color,solid});
  };
  const deck = draft + (cruise ? 6 : freight ? 4.2 : 1.2), hull = cruise ? "#263d53" : freight ? "#3c5966" : "#465d61";
  section(0,deck/2,0,beam,deck,length*.74,hull,true);
  for (const side of [-1,1]) {
    section(0,deck/2,side*length*.41,beam*.76,deck,length*.08,hull,true);
    section(0,deck/2,side*length*.475,beam*.43,deck,length*.05,hull,true);
  }
  if (cruise) {
    for (let tier=0;tier<5;tier++) {
      const y=deck + tier*height*.105, w=beam*(.95-tier*.035), l=length*(.85-tier*.085);
      section(0,y+height*.035,0,w,height*.07,l,"#e8e6dc");
      section(0,y+height*.084,0,w*.98,height*.029,l*.97,"#596e7b");
    }
    section(0,height*.78,-length*.13,beam*.29,height*.18,length*.065,"#354d73");
  } else if (freight) {
    const colors=["#965442","#6a8580","#496175","#9a7455"];
    for (let bay=0;bay<6;bay++) for (let row=0;row<3;row++) {
      const h=height*(.24+.05*((bay+row)%3));
      section((row-1)*beam*.29,deck+h/2,(bay-2)*length*.11,beam*.276,h,length*.105,colors[(bay*2+row)%colors.length]);
    }
    section(0,deck+height*.26,-length*.31,beam*.78,height*.52,length*.105,"#e1ddd1");
    section(0,deck+height*.51,-length*.31,beam*.88,height*.07,length*.12,"#748895");
  } else {
    section(0,deck+height*.14,length*.12,beam*.71,height*.28,length*.31,"#e5e0c9");
    section(0,deck+height*.26,length*.12,beam*.73,height*.065,length*.32,"#536d76");
    for (const side of [-1,1])
      section(side*beam*.35,height*.45,-length*.18,.26,height*.74,.26,"#a39173");
    section(0,height*.8,-length*.18,beam*.75,.3,.3,"#a39173");
  }
  return parts;
}

export function mooredHarborVessel(piece:string, id:string, name:string, centerX:number, centerZ:number,
    waterY:number, heading:number, scale=1): LayoutObject {
  const fit=harborVesselFit(piece);
  const item=makePieceObject(fit.model,id,name,[centerX,waterY-fit.profile.draft*scale,centerZ],
    degrees(heading+fit.profile.modelYaw));
  const existing=moorings.find(o=>o.piece===piece);
  if (existing) item.parts=structuredClone(existing.parts) as LayoutPart[];
  else if (!item.solid) item.parts=workshipParts(piece,fit);
  item.solid=true;
  if (existing) item.color=existing.color;
  item.size=item.size.map(v=>v*scale) as V3;
  return item;
}
