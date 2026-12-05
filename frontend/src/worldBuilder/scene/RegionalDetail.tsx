import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Group } from "three";
import { useExchangeBlock } from "./exchangeFile";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset";
import type { LayoutObject, V3 } from "../document/layoutDocument";
import { detailInRange, districtDetail, type Area } from "../generation/regionDetail";

function useNearby(area:Area,position?:V3) {
  const [near,setNear]=useState(false);
  const active=useRef(false);
  useFrame(({camera})=>{
    const {x,z}=camera.position;
    const next=detailInRange(area,x,z,active.current,position);
    if(next!==active.current){active.current=next;setNear(next);}
  });
  return near;
}

export function RegionalDetail({area,objects,children}:{area:Exclude<Area,"block">;objects:LayoutObject[];children:(items:LayoutObject[])=>ReactNode}){
  const near=useNearby(area);
  const items=useMemo(()=>near?districtDetail(area,objects):[],[near,area,objects]);
  return items.length?children(items):null;
}

function release(scene:Group) {
  const bitmaps=new Set<ImageBitmap>();
  scene.traverse(node=>{
    if(!("material" in node)) return;
    for(const material of Array.isArray(node.material)?node.material:[node.material]){
      for(const value of Object.values(material as object)){
        if(value?.isTexture && value.image?.close) bitmaps.add(value.image);
      }
    }
  });
  disposeVehicleAsset(scene);
  bitmaps.forEach(image=>image.close());
}

export function ExchangeBlock({item,children,onSelect}:{item:LayoutObject;children:ReactNode;onSelect?:(id:string)=>void}) {
  const model=useExchangeBlock(s=>s.model),walls=useExchangeBlock(s=>s.walls);
  const near=useNearby("block",item.position);
  const [ready,setReady]=useState<{file:File;scene:Group}|null>(null);
  const file=near?model?.file:undefined;
  useEffect(()=>{
    if(!file) return;
    let cancelled=false,owned:Group|undefined;
    void (async()=>{
      const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
      if(cancelled)return;
      const bytes=await file.arrayBuffer();
      if(cancelled)return;
      const {scene}=await new GLTFLoader().parseAsync(bytes,"");
      if(cancelled){release(scene);return;}
      owned=scene;
      setReady({file,scene});
    })().catch(()=>{if(!cancelled)console.warn("Exchange Avenue detail unavailable. Using the district buildings.");});
    return ()=>{cancelled=true;if(owned)release(owned);setReady(null);};
  },[file]);
  const scene=ready?.file===file?ready?.scene:null;
  useEffect(()=>{
    const layer=scene?.getObjectByName("Inset_Walls");
    if(layer)layer.visible=walls;
  },[scene,walls]);
  if(!scene) return children;
  const [x,y,z]=item.size;
  return <group position={item.position} rotation={[0,item.yaw*Math.PI/180,0]} scale={[x/200,y/70,z/120]}
    onClick={onSelect?e=>{if(e.button===0 && e.delta<5){e.stopPropagation();onSelect(item.id);}}:undefined}>
    <primitive object={scene} dispose={null}/>
  </group>;
}
