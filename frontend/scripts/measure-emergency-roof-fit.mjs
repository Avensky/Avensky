import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Box3, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";
import { patrolEquipmentPilots } from "../src/vehicles/equipment/patrolEquipmentPilot.ts";
import { mountEmergencyEquipmentPreview } from "../src/vehicles/equipment/mountEmergencyEquipment.ts";

// Geometry only: downward rays from above the donor. Sample the actual generated
// pad and housing extents; fail closed for missing hits or out-of-range contact.
export function measureRoof(root, survey) {
  root.updateMatrixWorld(true);
  const { origin, feet } = survey.sockets[0];
  const [x,y,z] = origin;
  const ceiling = new Box3().setFromObject(root).max.y+1;
  const meshes=[];root.traverse(o=>{if(o.isMesh)meshes.push(o);});
  const ray=new Raycaster();
  const height=(sx,sz)=>{
    ray.set(new Vector3(sx,ceiling,sz),new Vector3(0,-1,0));
    return ray.intersectObjects(meshes,false)[0]?.point.y ?? null;
  };
  const fit=mountEmergencyEquipmentPreview(root,survey,survey,[{part:"led-patrol-bar",socket:"roof-main"}]);
  if(!fit.ok)throw new Error(fit.reason);
  try {
    root.updateMatrixWorld(true);
    const boxes=[];
    fit.group.traverse(o=>{if(o.name==="roof support"||o.name==="lower housing")boxes.push({name:o.name,box:new Box3().setFromObject(o)});});
    const pads=boxes.filter(b=>b.name==="roof support").map(({box})=>{
      const samples=[];
      for(let i=0;i<3;i++)for(let j=0;j<3;j++)samples.push(height(box.min.x+(box.max.x-box.min.x)*i/2,box.min.z+(box.max.z-box.min.z)*j/2));
      const missing=samples.filter(h=>h===null).length;
      const offsets=samples.filter(h=>h!==null).map(h=>h-box.min.y);
      return {samples:samples.length,missing,minEmbed:offsets.length?Math.min(...offsets):null,maxEmbed:offsets.length?Math.max(...offsets):null};
    });
    const housing=boxes.find(b=>b.name==="lower housing").box;
    const clearances=[];
    for(let i=0;i<13;i++)for(let j=0;j<5;j++){
      const h=height(housing.min.x+(housing.max.x-housing.min.x)*i/12,housing.min.z+(housing.max.z-housing.min.z)*j/4);
      if(h!==null)clearances.push(housing.min.y-h);
    }
    const minClearance=clearances.length?Math.min(...clearances):null;
    const ok=pads.length===2&&pads.every(p=>p.missing===0&&p.minEmbed>=-.002&&p.maxEmbed<=.025)&&
      clearances.length===65&&minClearance>=.008;
    return {ok,vehicleId:survey.vehicleId,origin:[x,y,z],feet,pads,housingSamples:65,housingHits:clearances.length,minClearance};
  } finally {fit.dispose();}
}
export async function measureDonor(vehicleId,filename){
  const survey=patrolEquipmentPilots.find(p=>p.vehicleId===vehicleId);
  if(!survey)throw new Error("Unknown surveyed vehicle");
  const bytes=await readFile(filename);
  const sha256=createHash("sha256").update(bytes).digest("hex");
  if(sha256!==survey.assetSha256)throw new Error("Private donor digest mismatch");
  const {scene}=await loadVehicleGeometry(bytes);
  return {...measureRoof(scene,survey),sha256};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=await measureDonor(process.argv[2],process.argv[3]);
  console.log(JSON.stringify(result,null,2));
  if(!result.ok)process.exitCode=1;
}
