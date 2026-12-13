import { useEffect, useMemo, useState } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { resolveFinishTexture } from "../../assets/surfaceFinishCatalog";
import type { LayoutObject } from "../document/layoutDocument";
import type { Finish } from "../document/roomFinishes";

const sources = new Map<string,Promise<HTMLImageElement>>();
function photo(key: string) {
  const path = resolveFinishTexture(key, { enabled: stagingAssetsEnabled, hasAsset: assetAvailable });
  if (!path) return;
  if (!sources.has(path)) sources.set(path,new Promise<HTMLImageElement>((resolve,reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { sources.delete(path); reject(); };
    img.src = assetUrl(path);
  }));
  return sources.get(path);
}

function pattern(kind: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const wood = kind === "planks" || kind === "wood";
  const brick = kind === "brick";
  const tile = kind === "tile";
  const rows = brick ? 8 : wood ? 6 : tile ? 2 : 1;
  const w = brick ? 128 : tile ? 256 : 512, h = 512/rows;
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  g.fillStyle = wood ? "#583e2d" : "#aaa69e";
  g.fillRect(0,0,512,512);
  for(let i=0;i<rows;i++) for(let x=i%2 && !tile ? -w/2 : 0;x<512;x+=w){
    g.fillStyle = brick ? "#bf7058" : wood ? "#cc9c6c" : "#eeeae3";
    const gap = rows===1 ? 0 : wood ? 1 : 3;
    g.fillRect(x,i*h,w-gap,h-gap);
    g.fillStyle = "rgba(52,32,15," + random()*.11 + ")";
    g.fillRect(x,i*h,w-gap,h-gap);
  }
  for(let i=0;i< (kind==="marble"?18:wood?850:10000);i++){
    g.fillStyle="rgba(40,26,16,.085)";
    const x=random()*512,y=random()*512;
    if(kind==="marble"){
      g.strokeStyle="rgba(89,85,83,.12)";
      g.beginPath(); g.moveTo(x,0);
      for(let j=0;j<=512;j+=8) g.lineTo(x+Math.sin(j/40)*17+random()*6,j);
      g.stroke();
    } else g.fillRect(x,y,wood?random()*160:2,1);
  }
  return c;
}

function Face({index,finish,width,height,base}:{index:number;finish?:Finish;width:number;height:number;base:string}) {
  const kind=finish?.material ?? "paint";
  const [image,setImage]=useState<{kind:string;img:HTMLImageElement}>();
  useEffect(()=>{
    let active=true;
    photo(kind)?.then(img=>{if(active)setImage({kind,img});},()=>{});
    return ()=>{active=false;};
  },[kind]);
  const source=useMemo(()=>kind==="paint"?null:image?.kind===kind?image.img:pattern(kind),[kind,image]);
  const scale=finish?.scale ?? 1, angle=finish?.angle ?? 0;
  const map=useMemo(()=>{
    if(!source)return null;
    const texture=new CanvasTexture(source);
    texture.colorSpace=SRGBColorSpace;
    texture.wrapS=texture.wrapT=RepeatWrapping;
    texture.center.set(.5,.5);
    texture.repeat.set(width/scale,height/scale);
    texture.rotation=angle*Math.PI/180;
    return texture;
  },[source,width,height,scale,angle]);
  useEffect(()=>()=>map?.dispose(),[map]);
  return <meshStandardMaterial key={kind} attach={"material-"+index} color={finish?.tint ?? base} map={map}
    roughness={finish?.roughness ?? .85}/>;
}

export function PaintedPanel({item}:{item:LayoutObject}) {
  const [x,y,z]=item.size, wall=item.piece==="wall", part=item.parts[0];
  const start=wall?4:2;
  return <mesh position={part.position} scale={part.size} receiveShadow castShadow>
    <boxGeometry/>
    {[0,1,2,3,4,5].map(index=><Face key={index} index={index}
      finish={index===start?item.finishes?.front:index===start+1?item.finishes?.back:undefined}
      width={x*part.size[0]} height={wall?y*part.size[1]:z*part.size[2]} base={part.color ?? item.color}/>)}
  </mesh>;
}
