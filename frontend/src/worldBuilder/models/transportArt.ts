import {stripFixedRails} from "../fences/railGeometry";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useTransit, type Family } from "../scene/transitPack";
import { deckMaterials } from "../scene/streetSurface";
import { localArt } from "../state/localArt";
import { modelAsset, transportAssets } from "./modelCatalog";

const key = "transport-art-v1";
type Kit = Record<string, Blob>;
const useTransportStatus = create<{ kit?:Kit, busy:boolean, message:string }>(()=>({busy:false,message:""}));
let started = false;
async function digest(bytes:ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash), n=>n.toString(16).padStart(2,"0")).join("");
}
async function restore() {
  if (started) return;
  started=true;
  useTransportStatus.setState({busy:true});
  try {useTransportStatus.setState({kit:await localArt<Kit>(key)});}
  catch {useTransportStatus.setState({message:"Local storage unavailable. Using structural previews."});}
  finally {useTransportStatus.setState({busy:false});}
}
export async function installTransport(file:File|null) {
  if (useTransportStatus.getState().busy) return;
  started=true;
  useTransportStatus.setState({busy:true,message:""});
  try {
    let kit:Kit|undefined;
    if (file) {
      if (file.size>32*1024*1024) throw Error("Choose the Avensky Structures ZIP.");
      const bytes=await file.arrayBuffer();
      // Authenticate the whole archive before expanding any member.
      if (await digest(bytes)!=="de28e4d0c2e2a4b19ad767e9b6eef0523cf6d279b4b359a24ffa4e00ccd81ecd")
        throw Error("Choose the original Avensky-Structures.zip for this catalog.");
      const {unzip}=await import("fflate");
      const files=await new Promise<Record<string,Uint8Array>>((resolve,reject)=>
        unzip(new Uint8Array(bytes),(e,data)=>e?reject(e):resolve(data)));
      kit={};
      for (const asset of transportAssets) {
        const data=files[asset.id+".glb"];
        if (!data) throw Error("Incomplete kit");
        kit[asset.id]=new Blob([new Uint8Array(data)],{type:"model/gltf-binary"});
      }
    }
    await localArt(key,kit??null);
    useTransportStatus.setState({kit});
  } catch (e) {useTransportStatus.setState({message:e instanceof Error?e.message:"Unable to install this kit."});}
  finally {useTransportStatus.setState({busy:false});}
}
export function useTransportKit() {
  useEffect(()=>{void restore();},[]);
  return useTransportStatus();
}
// Ranking the palette should not initiate a read of either local archive.
export function useInstalledTransportPieces() {
  const kit = useTransportStatus(state => state.kit);
  const transit = useTransit(state => state.files);
  return useMemo(() => new Set([...Object.keys(kit ?? {}), ...Object.keys(transit ?? {})]
    .map(id => "prefab-" + id)), [kit, transit]);
}
// Share a single parse across visible copies. Release high-detail meshes when
// the final copy leaves the near-camera budget.
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Mesh, type Group, type Material } from "three";
export async function readTransportScene(id:string,blob:Blob){
  const bytes=await blob.arrayBuffer();
  if (await digest(bytes)!==modelAsset(id)?.lods[0].sha256) throw Error("Revision mismatch");
  const gltf=await new GLTFLoader().parseAsync(bytes,"");
  stripFixedRails(id,gltf);
  // The verified BridgeSet models have separate road, kerb and lining
  // materials. Mark only the measured carriageway primitives for scans.
  const asphalt=deckMaterials[id];
  if(asphalt)gltf.scene.traverse(node=>{
    if(node instanceof Mesh && asphalt.includes(gltf.parser.associations.get(node.material)?.materials??-1))
      node.userData.scannedDeck=true;
  });
  return gltf.scene;
}

const pool=new Map<Blob,{users:number,scene:Promise<Group>}>();
export function useTransportScene(id:string) {
  const {kit}=useTransportKit();
  const fitted=useTransit(s=>s.files?.[id as Family]);
  const blob=kit?.[id]??fitted;
  const [ready,setReady]=useState<{blob:Blob,root:Group}>();
  useEffect(()=>{
    if (!blob) return;
    let active=true;
    const entry=pool.get(blob)??{users:0,scene:readTransportScene(id,blob)};
    pool.set(blob,entry);
    entry.users++;
    void entry.scene.then(root=>{
      if(active) setReady({blob,root:root.clone(true)});
    }).catch(()=>useTransportStatus.setState({message:"Could not verify local geometry."}));
    return ()=>{
      active=false;
      if (--entry.users) return;
      pool.delete(blob);
      void entry.scene.then(root=>root.traverse(node=>{
        if(node instanceof Mesh) {
          node.geometry.dispose();
          for (const mat of [node.material].flat() as Material[]) mat.dispose();
        }
      })).catch(()=>{});
    };
  },[blob,id]);
  return ready && ready.blob===blob ? ready.root : undefined;
}
