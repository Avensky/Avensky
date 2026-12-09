import type { Group } from "three";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { create } from "zustand";
import { useEffect, useState } from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { artTransaction, localArt } from "../state/localArt";
import { originalPlants, plants, type PlantModel } from "./catalog.ts";

const key="plant-pack-v1";
const originalRevision=originalPlants.map(p=>p.sha256).join("");
const revision=plants.map(p=>p.sha256).join("");
const store=create<{installed:boolean;count:number;busy:boolean;error:string}>(()=>({installed:false,count:0,busy:false,error:""}));
let started=false;
export function usePlantPack(active=true) {
  const state=store();
  useEffect(()=>{
    if(!active || started || typeof indexedDB==="undefined")return;
    started=true;
    void localArt<string>(key).then(id=>{
      if(store.getState().installed)return;
      if(id===revision) store.setState({installed:true,count:plants.length});
      else if(id===originalRevision)store.setState({installed:true,count:originalPlants.length});
    }).catch(()=>{ /* The built-in planting stays available without storage. */ });
  },[active]);
  return state;
}

export async function installPlants(file:File) {
  if(store.getState().busy)return;
  store.setState({busy:true,error:""});
  try {
    const {readPlantPack}=await import("./readPlantPack");
    const blobs=await readPlantPack(file);
    // Update the completion marker and every model in one atomic write.
    await artTransaction("readwrite",db=>{
      for(const [id,blob] of blobs) db.put(blob,key+"/"+id);
      db.put(blobs.size===plants.length?revision:originalRevision,key);
      return ()=>undefined;
    });
    store.setState({installed:true,count:blobs.size});
  } catch(e) {
    store.setState({error:e instanceof Error?e.message:"Could not install plants on this device."});
  } finally { store.setState({busy:false}); }
}

export const hasPlant=(p:PlantModel,installed:boolean)=>installed ||
  ((stagingAssetsEnabled || (import.meta.env.DEV && import.meta.env.VITE_LOCAL_MEADOW==="1")) && assetAvailable(p.path));
export async function readPlant(p:PlantModel,installed:boolean) {
  const loader=new GLTFLoader().register(embeddedTextureImages);
  if(installed) {
    const blob=await localArt<Blob>(key+"/"+p.id);
    if(!blob) throw Error("Reinstall the plant pack.");
    return (await loader.parseAsync(await blob.arrayBuffer(),"")).scene;
  }
  return (await loader.loadAsync(assetUrl(p.path))).scene;
}

export function usePlantScene(model:PlantModel,installed:boolean){
  const [art,setArt]=useState<Group>();
  useEffect(()=>{
    if(!hasPlant(model,installed))return;
    let active=true,owned:Group|undefined;
    void readPlant(model,installed).then(scene=>{
      if(!active){releaseLocalScene(scene);return;}
      owned=scene;
      setArt(scene);
    }).catch(()=>{ /* Keep the built-in silhouette if optional art fails. */ });
    return ()=>{active=false;if(owned)releaseLocalScene(owned);};
  },[installed,model]);
  return art;
}
