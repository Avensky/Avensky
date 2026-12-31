import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Mesh, MeshStandardMaterial, Vector3, type Group } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { streetFinish } from "./streetSurface";
import { releaseLocalScene } from "./releaseLocalScene";
import { bridgePath, nearbyTransit, transitSlots, type TransitSlot } from "./transitFit";
import { installTransit, useTransit, verifiedTransit, type Family } from "./transitPack";

type Models=Map<string,Mesh>;
function useFamily(family:Family,blob?:Blob){
  const [loaded,setLoaded]=useState<{blob:Blob;models:Models}>();
  useEffect(()=>{
    if(!blob)return;
    let disposed=false,owned:Group|undefined;
    async function load(file:Blob){
      const data=await verifiedTransit(family,file);
      const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
      if(disposed)return;
      const {scene}=await new GLTFLoader().parseAsync(data,"");
      if(disposed){releaseLocalScene(scene);return;}
      owned=scene;
      const models:Models=new Map();
      scene.traverse(m=>{if(m instanceof Mesh)models.set(m.name,m);});
      setLoaded({blob:file,models});
    }
    void load(blob).catch(()=>{if(!disposed)useTransit.setState({message:"Could not read "+family+". Reinstall Avensky-Transit.zip."});});
    return ()=>{
      disposed=true;
      if(owned)releaseLocalScene(owned);
      setLoaded(undefined);
    };
  },[family,blob]);
  return loaded?.blob===blob ? loaded?.models : undefined;
}

export function useTransitArt(objects:LayoutObject[],exclude:string|null,enabled:boolean){
  const files=useTransit(s=>enabled?s.files:undefined);
  const plan=useMemo(()=>{
    if(!files)return;
    const items=objects.filter(o=>o.id!==exclude);
    return {slots:transitSlots(items),path:bridgePath(items),asphalt:items.some(o=>streetFinish(o)==="asphalt")};
  },[objects,exclude,files]);
  useEffect(()=>{if(enabled)void installTransit();},[enabled]);
  const [near,setNear]=useState<Set<Family>>(()=>new Set());
  const last=useRef<{plan:typeof plan;at:Vector3}>(undefined);
  useFrame(({camera:{position:p}})=>{
    if(!plan || (last.current?.plan===plan && last.current.at.distanceToSquared(p)<100))return;
    last.current={plan,at:p.clone()};
    const next=nearbyTransit(plan.slots,plan.path,[p.x,p.y,p.z],near);
    if(next.size!==near.size || [...next].some(f=>!near.has(f)))setNear(next);
  });
  const Airliner=useFamily("Airliner",near.has("Airliner")?files?.Airliner:undefined);
  const Yacht=useFamily("Yacht",near.has("Yacht")?files?.Yacht:undefined);
  const Bridge=useFamily("Bridge",near.has("Bridge")?files?.Bridge:undefined);
  const Bore=useFamily("Bore",near.has("Bore")?files?.Bore:undefined);
  const Garage=useFamily("Garage",near.has("Garage")?files?.Garage:undefined);
  const Asphalt=useFamily("Asphalt",plan?.asphalt?files?.Asphalt:undefined);
  return useMemo(()=>{
    const meshes={Airliner,Yacht,Bridge,Bore,Garage,Asphalt};
    const batches=new Map<Mesh,TransitSlot[]>(),replaced=new Set<string>();
    for(const slot of plan?.slots??[]){
      const mesh=meshes[slot.family]?.get(slot.node);
      if(!mesh)continue;
      if(slot.replace)replaced.add(slot.item.id);
      if(!batches.has(mesh))batches.set(mesh,[]);
      batches.get(mesh)!.push(slot);
    }
    const scan=Asphalt?.get("Aggregate")?.material;
    return {batches,replaced,fittedBore:!!Bore?.has("Vault"),path:plan?.path,arch:Bridge?.get("Arch"),photo:scan instanceof MeshStandardMaterial?scan:undefined};
  },[plan,Airliner,Yacht,Bridge,Bore,Garage,Asphalt]);
}
