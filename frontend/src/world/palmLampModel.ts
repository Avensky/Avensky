import {
  BufferAttribute, BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, SRGBColorSpace, TextureLoader,
} from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";

// Exterior Props Library, Street Lamp (node 331) and its shared palette.
// Pin both slices so a replacement pack cannot be interpreted with stale
// accessor offsets. Only 92 KB of the private 50 MB GLB are needed.
const pack="/models/staging-evaluation/world/street-props/exterior-props-library.glb";
const bin=764484;
const mesh={offset:bin+21979352,size:26424,sha:"53b8f9e0c328b1253129b21be4abae3e6dfe2070affbee5190ea0bf7ee4293e8"};
const palette={offset:bin+40227600,size:65158,sha:"141b6477f488635228564e91d7a550e4d19a7c41990daa824ce24ad0d286039b"};

export async function loadPalmLamp(signal:AbortSignal) {
  if(!stagingAssetsEnabled || !assetAvailable(pack) || signal.aborted) return;
  let full:ArrayBuffer|undefined;
  async function read({offset,size,sha}:typeof mesh) {
    let data:ArrayBuffer;
    if(full) data=full.slice(offset,offset+size);
    else {
      const response=await fetch(assetUrl(pack),{signal,headers:{Range:`bytes=${offset}-${offset+size-1}`}});
      if(!response.ok) throw Error("Street lamp asset unavailable");
      data=await response.arrayBuffer();
      if(response.status===200 && data.byteLength===50388424) {
        // An origin that ignores Range should only be read once.
        full=data;
        data=full.slice(offset,offset+size);
      }
    }
    if(data.byteLength!==size) throw Error("Invalid street lamp length");
    const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",data));
    if(Array.from(hash,n=>n.toString(16).padStart(2,"0")).join("")!==sha)
      throw Error("Street lamp revision mismatch");
    return data;
  }
  const bytes=await read(mesh), png=await read(palette);
  if(signal.aborted) return;
  const url=URL.createObjectURL(new Blob([png],{type:"image/png"}));
  const map=await new TextureLoader().loadAsync(url).finally(()=>URL.revokeObjectURL(url));
  if(signal.aborted) { map.dispose(); return; }
  map.colorSpace=SRGBColorSpace;
  map.flipY=false;

  // Keep the GLB's real base, curved braces and luminaire. Extend only
  // the shaft and outreach for a road installation with the head at 8.5 m.
  const source=new Float32Array(bytes,8664), indices=new Uint16Array(bytes,0,4332);
  const positions:number[]=[], uv:number[]=[], body:number[]=[], lens:number[]=[];
  for(let i=0;i<source.length;i+=5) {
    const x=source[i], y=source[i+1], z=source[i+2];
    const arm=y>2 ? Math.min(1,Math.max(0,(-z-.055)/.33)) : 0;
    positions.push(1.8*x,1.8*y+(y>2 ? 4.4 : 0),1.8*z-2.1*arm);
    uv.push(source[i+3],source[i+4]);
  }
  for(let i=0;i<indices.length;i+=3) {
    // The glass has its own swatch in the shared color palette.
    const group=uv[2*indices[i]]>.58 ? lens : body;
    group.push(indices[i],indices[i+1],indices[i+2]);
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(new BufferAttribute(new Uint16Array([...body,...lens]),1));
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
  geometry.addGroup(0,body.length,0);
  geometry.addGroup(body.length,lens.length,1);
  geometry.computeVertexNormals();
  const frame=new MeshStandardMaterial({map,metalness:.26,roughness:.62});
  const glass=new MeshStandardMaterial({map,emissive:0xffe3b1,emissiveIntensity:0});
  return {geometry,frame,glass,dispose() {
    geometry.dispose(); frame.dispose(); glass.dispose(); map.dispose();
  }};
}
