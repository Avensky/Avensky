import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Group } from "three";
import { nearbyParcels, useParcelPack } from "./parcelPack";
import { parcelIndex, sites } from "../generation/cityParcels";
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
  return <LocalBuilding item={item} onSelect={onSelect} walls={walls} original={[200,70,120]}
    file={near?model?.file:undefined}>{children}</LocalBuilding>;
}

type BuildingProps={item:LayoutObject;children:ReactNode;onSelect?:(id:string)=>void;file?:Blob;walls:boolean;original:V3};

function LocalBuilding({item,children,onSelect,file,walls,original}:BuildingProps) {
  const [ready,setReady]=useState<{file:Blob;scene:Group}|null>(null);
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
  return <group position={item.position} rotation={[0,item.yaw*Math.PI/180,0]} scale={[x/original[0],y/original[1],z/original[2]]}
    onClick={onSelect?e=>{if(e.button===0 && e.delta<5){e.stopPropagation();onSelect(item.id);}}:undefined}>
    <primitive object={scene} dispose={null}/>
  </group>;
}

type ParcelsProps = {
  items:LayoutObject[];
  onSelect?:(id:string)=>void;
  children:(o:LayoutObject)=>ReactNode;
};

export function ParcelBuildings({items,onSelect,children}:ParcelsProps) {
  const {files,walls}=useParcelPack();
  const [active,set]=useState<string[]>([]);
  const last=useRef({x:Infinity,y:Infinity,z:Infinity,items,files});
  useFrame(({camera})=>{
    if(!files)return;
    const {x,y,z}=camera.position,prev=last.current;
    if(prev.items===items && prev.files===files && Math.hypot(x-prev.x,y-prev.y,z-prev.z)<2)return;
    last.current={x,y,z,items,files};
    const next=nearbyParcels(items,x,z,active,y);
    if(next.length!==active.length || next.some((id,i)=>active[i]!==id))set(next);
  });
  return items.map(item=>{
    const i=parcelIndex(item.piece)!;
    return <LocalBuilding key={item.id} item={item} onSelect={onSelect} original={sites[i].size}
      walls={walls} file={active.includes(item.id)?files?.[i]:undefined}>{children(item)}</LocalBuilding>;
  });
}
