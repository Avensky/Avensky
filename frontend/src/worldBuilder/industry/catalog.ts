import manifest from "./works.json" with {type:"json"};
import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";
export const works=manifest;
export type IndustrialModel=typeof manifest.models[number];
const byId=new Map(works.models.map(m=>[m.id,m]));
export const industrialModel=(id:string)=>byId.get(id);
export function industryGroup(name:string) {
  if(/playground|swing|circus|concert|sand castle|outdoor table|shelter/i.test(name))return "Parks and recreation";
  if(/helipad|dock|railway|garden bridge|stonebridge|concrete bridge/i.test(name))return "Transport structures";
  if(/crane|straddle|container/i.test(name))return "Freight and cranes";
  if(/antenna|radio|satellite|tele/i.test(name))return "Communications";
  if(/electric|turbine|transformer|pylon|power|pole|cable/i.test(name))return "Power and utilities";
  if(/stair|bridge|scaffold|fence/i.test(name))return "Site access";
  if(/building|house|warehouse|^storage$/i.test(name))return "Factory buildings";
  if(/tank|storage|silo|water/i.test(name))return "Storage and tanks";
  return "Processing and extraction";
}
const box=(position:V3,size:V3,color:string,solid=true):LayoutPart=>({shape:"box",position,size,color,solid});
function structure(model:IndustrialModel){
  if(model.id.startsWith("city-")){
    if(/bridge|railway|dock|helipad/.test(model.id))return [box([0,.18,0],[1,.12,1],"#8a928d",false)];
    if(/crane|tent|shelter|swing|stage/.test(model.id))return [-1,1].map(s=>box([s*.42,.42,0],[.06,.84,.08],"#ae8656"));
    return [box([0,.40,0],[.62,.8,.62],"#ae8656")];
  }
  const n=Number(model.id.slice(-3));
  if([22,23,62].includes(n))return [box([0,.5,0],[1,1,1],"#435259",false)];
  if([45,47,76,125].includes(n)){
    // Open under the gantry. Never fill its travel span with a solid box.
    const parts=[box([0,.75,0],[.95,.08,.99],"#d79a32",false)];
    for(const x of [-.4,.4])for(const z of [-.19,.19])parts.push(box([x,.36,z],[.1,.72,.06],"#bc6a34"));
    return parts;
  }
  if([0,1,2,3,63,64,65,66,72,97,98,136].includes(n))
    return [box([0,.5,0],[.17,1,.17],"#919998"),box([0,.84,0],[.92,.04,.13],"#646969",false)];
  if(n===117)return Array.from({length:28},(_,i)=>box([0,(i+.5)/28,(i+.5)/28-.5],[1,1/28,1/28],"#8d9592"));
  if([16,17,118,119].includes(n))return [box([0,.83,0],[1,.065,.48],"#a7afaf")];
  if(n===120||n===121)return [box([0,.9,0],[1,.08,1],"#7a8c96"),box([0,.43,-.48],[1,.86,.04],"#969fa4"),
    ...[-1,1].map(s=>box([s*.48,.43,0],[.04,.86,1],"#969fa4"))];
  return [box([0,.46,0],[.92,.92,.92],"#89989a"),box([0,.95,0],[.96,.06,.96],"#718183",false)];
}
export const industryPieces:Piece[]=works.models.filter(m=>!m.id.startsWith("stage-prop-")).map(m=>{
  const parts=structure(m);
  return {id:m.id,label:m.label,collection:industryGroup(m.label),category:"props",size:m.size as V3,
    color:"#a3ada9",solid:parts.some(p=>p.solid),parts,description:(m.id.startsWith("city-")?"City collection · ":"Refinery collection · ")+industryGroup(m.label)+" · simplified collision"};
});
export const ladder:Piece={id:"works-access-ladder",label:"Fixed access ladder",category:"props",size:[.88,4.2,.24],
  description:"Walk into the rungs to climb to a flush landing",collection:"Site access",color:"#ebb140",solid:true,
  parts:[...[-1,1].map(s=>box([s*.455,.5,0],[.09,1,.8],"#eaae35")),
    ...Array.from({length:15},(_,i)=>box([0,(i+.5)/15,0],[.92,.017,.38],"#c5d0ce",false)),
    box([0,.5,.23],[.85,1,.1],"#455760")]};
export async function verifyIndustry(file:Blob) {
  if(file.size!==works.bytes)throw Error("Choose Avensky-Industry.glb from this release.");
  const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("")!==works.sha256)
    throw Error("Industrial model file failed verification.");
}
