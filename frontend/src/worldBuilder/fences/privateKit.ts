import { useEffect } from "react";
import { create } from "zustand";
import { SRGBColorSpace, Texture, type BufferGeometry } from "three";
import type { FenceSource } from "./fencePack";

export type FenceKit = {shapes:Map<string,BufferGeometry>; texture:Texture};
export const useFenceStatus = create<{kit:FenceKit|null; busy:boolean; error:string}>(()=>({kit:null,busy:false,error:""}));

// No file contents, object URLs or texture paths enter a map or a server request.
function cache(value?:FenceSource|null) {
  return new Promise<FenceSource|undefined>((resolve,reject)=>{
    const request = indexedDB.open("avensky-world-art",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("kits");
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction("kits",value===undefined?"readonly":"readwrite");
      const store=tx.objectStore("kits"), key="road-fence-v1";
      const read=value===undefined ? store.get(key) : null;
      if (value===null) store.delete(key);
      else if (value) store.put(value,key);
      tx.oncomplete=()=>resolve(read?.result);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
function dispose(kit:FenceKit|null) {
  kit?.texture.dispose();
  kit?.shapes.forEach(g=>g.dispose());
}
let started=false;
export async function changeFenceKit(file?:File|null) {
  if (useFenceStatus.getState().busy) return;
  started=true;
  useFenceStatus.setState({busy:true,error:""});
  let candidate:FenceKit|null=null;
  try {
    const source=file===undefined ? await cache() : file ? await (await import("./fencePack")).prepareFenceKit(file) : null;
    if (source) {
      const {fitFences}=await import("./fencePack");
      const image=new Image(), url=URL.createObjectURL(source.atlas);
      try {
        image.src=url;
        await image.decode();
      } finally { URL.revokeObjectURL(url); }
      const texture=new Texture(image);
      texture.colorSpace=SRGBColorSpace;
      texture.needsUpdate=true;
      candidate={texture,shapes:fitFences(source)};
    }
    if (file!==undefined) await cache(source ?? null);
    const previous=useFenceStatus.getState().kit;
    useFenceStatus.setState({kit:candidate});
    dispose(previous);
  } catch(e) {
    dispose(candidate);
    useFenceStatus.setState({error:e instanceof Error ? e.message : "Allow browser storage for the road fence kit."});
  } finally { useFenceStatus.setState({busy:false}); }
}
export function useFenceKit(enabled=true) {
  const result=useFenceStatus(s=>enabled?s.kit:null);
  useEffect(()=>{ if(enabled && !started && typeof indexedDB!=="undefined") void changeFenceKit(); },[enabled]);
  return result;
}
