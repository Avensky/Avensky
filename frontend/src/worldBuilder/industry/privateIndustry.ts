import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { BufferAttribute, BufferGeometry, DoubleSide, MeshStandardMaterial, SRGBColorSpace, Texture, RepeatWrapping } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { localArt } from "../state/localArt";
import { industrialModel, verifyIndustry, works, type IndustrialModel } from "./catalog";

const empty:ReadonlySet<string>=new Set();
const key="industry/"+works.sha256;
const useArt=create<{file?:Blob;error?:string;busy?:boolean}>(()=>({}));
let restoring=false;
export function useIndustry(active:boolean) {
  const state=useArt();
  useEffect(()=>{
    if(!active||restoring||typeof indexedDB==="undefined")return;
    restoring=true;
    void localArt<Blob>(key).then(file=>{
      if(file?.size===works.bytes&&!useArt.getState().file)useArt.setState({file});
    }).catch(()=>{restoring=false;});
  },[active]);
  return state;
}
export async function install(file:File){
  useArt.setState({busy:true,error:undefined});
  try {
    await verifyIndustry(file);
    await localArt(key,file);
    useArt.setState({file});
  }catch(e){useArt.setState({error:e instanceof Error?e.message:"Unable to install industry pack."});}
  finally{useArt.setState({busy:false});}
}
// The exporter packs independent indexed buffers and one atlas. Read only the
// visible models from the verified blob, even when the full site is installed.
const slice=(file:Blob,[offset,size]:number[])=>file.slice(offset,offset+size);
async function loadPart(file:Blob,model:IndustrialModel){
  const [p,n,uv,i]=await Promise.all(model.ranges.map(r=>slice(file,r).arrayBuffer()));
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new BufferAttribute(new Float32Array(p),3));
  mesh.setAttribute("normal",new BufferAttribute(new Float32Array(n),3));
  mesh.setAttribute("uv",new BufferAttribute(new Float32Array(uv),2));
  mesh.setIndex(new BufferAttribute(model.wide?new Uint32Array(i):new Uint16Array(i),1));
  return mesh;
}
export function useWorksMeshes(objects:LayoutObject[],enabled:boolean){
  const groups=useMemo(()=>{
    const map=new Map<string,LayoutObject[]>();
    if(enabled)for(const o of objects)if(industrialModel(o.piece)){
      if(!map.has(o.piece))map.set(o.piece,[]);
      map.get(o.piece)!.push(o);
    }
    return map;
  },[objects,enabled]);
  const {file}=useIndustry(groups.size>0);
  const ids=[...groups.keys()].sort().join(",");
  const [ready,setReady]=useState<{file:Blob;material:MeshStandardMaterial;meshes:Map<string,BufferGeometry>;alive:()=>boolean}>();
  const active=ids.length>0;
  useEffect(()=>{
    if(!file||!active)return;
    let live=true;
    const meshes=new Map<string,BufferGeometry>();
    let bitmap:ImageBitmap|undefined;
    let material:MeshStandardMaterial|undefined;
    void createImageBitmap(slice(file,works.atlas),{resizeWidth:2048,resizeHeight:2048,resizeQuality:"high"}).then(image=>{
      if(!live){image.close();return;}
      bitmap=image;
      const map=new Texture(image);map.flipY=false;map.colorSpace=SRGBColorSpace;map.wrapS=map.wrapT=RepeatWrapping;map.needsUpdate=true;
      material=new MeshStandardMaterial({map,roughness:.78,metalness:.14,side:DoubleSide});
      setReady({file,material,meshes,alive:()=>live});
    }).catch(()=>useArt.setState({error:"Industrial texture unavailable. Reinstall the GLB."}));
    return ()=>{live=false;bitmap?.close();material?.map?.dispose();material?.dispose();
      for(const mesh of meshes.values())mesh.dispose();meshes.clear();};
  },[file,active]);
  const [loadedIds,setLoaded]=useState<{owner:typeof ready;ids:Set<string>}>();
  useEffect(()=>{
    if(!file||!ids||!ready?.alive()||ready.file!==file)return;
    let live=true;
    const wanted=new Set(ids.split(","));
    const priorSize=ready.meshes.size;
    for(const [id,mesh] of ready.meshes)if(!wanted.has(id)){mesh.dispose();ready.meshes.delete(id);}
    if(ready.meshes.size!==priorSize)queueMicrotask(()=>{if(live)setLoaded({owner:ready,ids:new Set(ready.meshes.keys())});});
    for(const id of wanted)if(!ready.meshes.has(id)){
      void loadPart(file,industrialModel(id)!).then(mesh=>{
        if(!live){mesh.dispose();return;}
        ready.meshes.set(id,mesh);setLoaded({owner:ready,ids:new Set(ready.meshes.keys())});
      }).catch(()=>useArt.setState({error:"Industrial mesh unavailable. Reinstall the GLB."}));
    }
    return ()=>{live=false;};
  },[ready,ids,file]);
  const draw=active&&ready?.alive()&&ready.file===file?ready:undefined;
  const loaded=draw&&loadedIds?.owner===draw?loadedIds.ids:empty;
  return {loaded,draw,groups};
}
