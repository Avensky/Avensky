import { unzipSync } from "fflate";
import { requiredCount, originalPlants, plants, versions } from "./catalog.ts";

export async function readPlantPack(file:Blob) {
  const paths=new Map(plants.map(p=>[p.path.slice(1),p]));
  const bytes=Math.max(...versions.map(v=>v.reduce((n,p)=>n+p.bytes,0)));
  const sizes=new Map<string,Set<number>>();
  for(const pack of versions)for(const p of pack){
    if(!sizes.has(p.id))sizes.set(p.id,new Set());
    sizes.get(p.id)!.add(p.bytes);
  }
  if(file.size>bytes+1024*1024)throw Error("Choose the Avensky Planting ZIP.");
  // The delivery archive stores GLBs unchanged. Never inflate an arbitrary zip.
  let count=originalPlants.length;
  const found=new Set<string>();
  const contents=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
    const model=paths.get(f.name);
    if(model)count=Math.max(count,requiredCount(model));
    if(!model || f.compression!==0 || !sizes.get(model.id)?.has(f.size) || f.originalSize!==f.size || found.has(f.name))return false;
    found.add(f.name);
    return true;
  }});
  const blobs=new Map<string,Blob>();
  const pack=versions.find(v=>v.length===count)!;
  for(const p of pack) {
    const path=p.path.slice(1);
    const data=contents[path];
    if(!data || data.byteLength!==p.bytes)throw Error("Missing or outdated model · "+p.label);
    const copy=new Uint8Array(data);
    const hash=await crypto.subtle.digest("SHA-256",copy);
    if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")!==p.sha256)
      throw Error("Model failed verification · "+p.label);
    blobs.set(p.id,new Blob([copy],{type:"model/gltf-binary"}));
  }
  return blobs;
}
