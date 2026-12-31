import type { Material, Mesh, MeshStandardMaterial, Object3D } from "three";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../tools/roadLensData.ts";
import { AMBULANCE_ID } from "./emergencyLenses.ts";

const tag = /^AvenskyRoadLamp:(head|tail|turn):(left|right):\d+$/;
type Role = "head" | "tail" | "turn";
type Side = "left" | "right";
export function ambulanceRoadPower(role: Role, side: Side, mask: number, cluster: number, elapsed: number) {
  const high = Boolean(cluster & 8), night = high || Boolean(mask & VehicleFlags.HEADLIGHTS);
  if(role==="head")return high?3.3:night?1.8:0;
  if(role==="tail")return cluster & SERVICE_BRAKE_LAMP ? 3.2 : night ? .65 : 0;
  const flag=side==="left"?VehicleFlags.BLINKER_LEFT:VehicleFlags.BLINKER_RIGHT;
  return Number.isFinite(elapsed) && elapsed>=0 && elapsed%1<.5 && (mask & (flag|VehicleFlags.HAZARDS)) ? 2.8 : 0;
}
export function mountAmbulanceRoadLamps(root:Object3D, model:string) {
  if(model!==AMBULANCE_ID)return;
  const sources=new Map<Material,{role:Role;side:Side}>();
  const targets:{mesh:Mesh;original:Material|Material[]}[]=[];
  let invalid=false;
  root.traverse(object=>{
    const mesh=object as Mesh;if(!mesh.isMesh)return;
    const list=Array.isArray(mesh.material)?mesh.material:[mesh.material];let found=false;
    for(const m of list){
      if(!m.name.startsWith("AvenskyRoadLamp:"))continue;
      const match=tag.exec(m.name);
      if(!match||!(m as MeshStandardMaterial).isMeshStandardMaterial){invalid=true;continue;}
      sources.set(m,{role:match[1] as Role,side:match[2] as Side});found=true;
    }
    if(found)targets.push({mesh,original:mesh.material});
  });
  if(invalid||new Set([...sources.values()].map(x=>x.role+":"+x.side)).size!==6)return;
  const owned=new Map<Material,MeshStandardMaterial>();
  for(const [source,{role}] of sources){
    const m=(source as MeshStandardMaterial).clone();
    m.emissive.setRGB(...(role==="head"?[1,.94,.82]:role==="tail"?[1,.007,.012]:[1,.27,.006]) as [number,number,number]);
    m.emissiveIntensity=0;owned.set(source,m);
  }
  const changes=targets.map(({mesh,original})=>{
    const replace=(m:Material)=>owned.get(m)??m;
    const installed=Array.isArray(original)?original.map(replace):replace(original);
    mesh.material=installed;return {mesh,original,installed};
  });
  let disposed=false;
  return {
    update(mask:number,cluster:number,elapsed:number){
      if(disposed)return false;let changed=false;
      for(const [source,{role,side}] of sources){
        const m=owned.get(source)!;const power=ambulanceRoadPower(role,side,mask,cluster,elapsed);
        if(m.emissiveIntensity!==power){m.emissiveIntensity=power;changed=true;}
      }
      return changed;
    },
    dispose(){if(disposed)return;disposed=true;
      for(const {mesh,original,installed} of changes)if(mesh.material===installed)mesh.material=original;
      for(const m of owned.values())m.dispose();
    },
  };
}
