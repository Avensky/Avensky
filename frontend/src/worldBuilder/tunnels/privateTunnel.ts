import { useEffect } from "react";
import { create } from "zustand";
import { RepeatWrapping, SRGBColorSpace, Texture } from "three";
import { localArt } from "../state/localArt";
import { readTunnel, type Style, type TunnelKit } from "./tunnelGeometry";

type Source={text:string; style:Style; finish?:File};
type Installed=TunnelKit & {style:Style;map:Texture|null;finish?:string};
const key="tunnel-system-v1";
export const useStatus=create<{kit:Installed|null;busy:boolean;error:string}>(()=>({kit:null,busy:false,error:""}));
let started=false;

function release(map?:Texture|null) {
  map?.dispose();
  if(map) (map.image as ImageBitmap).close();
}

// The optional tile is projected on the lining. Supplier UV atlases for
// signs, doors and hardware belong to separate meshes.
async function tile(file:File) {
  if(!/^Tunnel(Brick01|Concrete(02)?)_AlbedoAlpha(\(\d+\))?\.(webp|png)$/i.test(file.name) || file.size>12*1024*1024)
    throw Error("Choose a TunnelBrick01, TunnelConcrete or TunnelConcrete02 AlbedoAlpha tile.");
  const image=await createImageBitmap(file,{resizeWidth:1024,resizeHeight:1024,imageOrientation:"flipY"});
  const map=new Texture(image);
  map.colorSpace=SRGBColorSpace;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

export async function install(change?:File|Style|null|"clear") {
  const {kit,busy}=useStatus.getState();
  if(busy) return;
  started=true;
  useStatus.setState({busy:true,error:""});
  let map:Texture|null=null;
  try {
    let source:Source|undefined;
    if(change instanceof File && !kit) {
      if(change.size>8*1024*1024) throw Error("Choose Tunnelsystem.obj under 8 MiB.");
      source={text:await change.text(),style:"B"};
    } else if(change!==null) {
      source=await localArt<Source>(key);
      if(source && change instanceof File) source.finish=change;
      else if(source && change==="clear") delete source.finish;
      else if(source && typeof change==="string" && change!=="clear") source.style=change;
    }
    const modules=source?readTunnel(source.text,source.style):null;
    if(source?.finish) map=await tile(source.finish);
    if(change!==undefined) await localArt(key,source??null);
    useStatus.setState({kit:modules && source?{...modules,map,style:source.style,finish:source.finish?.name}:null});
    release(kit?.map);
  } catch(e) {
    release(map);
    useStatus.setState({error:e instanceof Error?e.message:"Allow local storage to install tunnels."});
  } finally {useStatus.setState({busy:false});}
}

export function useTunnelKit(enabled:boolean) {
  const kit=useStatus(s=>enabled?s.kit:null);
  useEffect(()=>{if(enabled && !started && typeof indexedDB!=="undefined") void install();},[enabled]);
  return kit;
}
