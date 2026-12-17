import { localArt } from "../state/localArt";
import { useEffect } from "react";
import { create } from "zustand";
import { SRGBColorSpace, Texture, type BufferGeometry } from "three";
import type { FenceSource } from "./fencePack";

export type FenceKit = {shapes:Map<string,BufferGeometry>; texture:Texture};
export const useFenceStatus = create<{kit:FenceKit|null; busy:boolean; error:string}>(()=>({kit:null,busy:false,error:""}));

// No file contents, object URLs or texture paths enter a map or a server request.
const cache=(value?:FenceSource|null)=>localArt("road-fence-v1",value);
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
