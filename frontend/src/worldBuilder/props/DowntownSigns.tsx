import { useEffect, useMemo, useState } from "react";
import { BoxGeometry, CanvasTexture, DoubleSide, Matrix4, PlaneGeometry, SRGBColorSpace } from "three";
import type { LayoutObject, V3 } from "../document/layoutDocument";
import { partTransform } from "../document/layoutDocument";
import type { SignalPart } from "../roads/downtownFixtures";
import { mastHardware } from "../roads/signalMast";
import { downtownSigns } from "./downtownSignKit";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Kit = Awaited<ReturnType<typeof downtownSigns>>;
const simple={blade:new BoxGeometry(),post:new BoxGeometry().translate(0,.5,0)};
type Plate={id:string; text:string; position:V3; width:number; height:number; yaw:number};

const turnKey="\0left-only";
function plateFor(o:SignalPart):Plate[] {
  const stop=o.piece==="regional-stop";
  const prefix=stop?"Stop · ":"Signal · ";
  const arm=stop?undefined:mastHardware(o);
  const boards:Plate[]=[];
  if(arm && o.program?.dedicated){
    // Only the left-only profile excludes the U-turn at this lane.
    const x=arm.length-1.03;
    const local:V3=[x/o.size[0]-.443,arm.elevation(x)/o.size[1],-.03/o.size[2]];
    const {position,yaw}=partTransform(o,{shape:"box",position:local,size:[1,1,1]});
    boards.push({id:o.id,text:turnKey,position,width:.78,height:.86,yaw:yaw+Math.PI});
  }
  const text=o.name.startsWith(prefix)?o.name.slice(prefix.length).trim():"";
  if(!text)return boards;
  const width=stop?1.95:arm?.width??2.85, height=stop?.42:arm?.height??.59;
  const local:V3=stop?[0,3.12/o.size[1],.072/o.size[2]]:
    arm?.plate??[-.443+(width/2-.12)/o.size[0],.907,-.14/o.size[2]];
  const {position,yaw}=partTransform(o,{shape:"box",position:local,size:[1,1,1]});
  boards.push({id:o.id,text,position,width,height,yaw:stop?yaw:yaw+Math.PI});
  return boards;
}

// Batch lettering per tile, with one canvas row per distinct crossing name.
function lettering(plates:Plate[]) {
  if(!plates.length)return;
  const names=[...new Set(plates.map(p=>p.text))];
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=128*names.length;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="#075740";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#ffffff";ctx.font="bold 84px sans-serif";
  ctx.textAlign="center";ctx.textBaseline="middle";
  names.forEach((s,i)=>{
    ctx.save();
    ctx.translate(0,128*i);
    if(s===turnKey){
      ctx.scale(4,1);
      ctx.fillRect(0,0,128,128);
      ctx.strokeStyle=ctx.fillStyle="#111619";
      ctx.lineWidth=3;
      ctx.strokeRect(4,5,120,118);
      ctx.fillRect(4,83,120,3);
      ctx.lineWidth=12;
      ctx.beginPath();ctx.moveTo(88,77);ctx.lineTo(88,57);
      ctx.quadraticCurveTo(88,34,64,34);ctx.lineTo(46,34);ctx.stroke();
      ctx.beginPath();ctx.moveTo(24,34);ctx.lineTo(52,12);ctx.lineTo(52,56);ctx.fill();
      ctx.font="bold 19px sans-serif";ctx.fillText("NO U TURN",64,105,110);
    }else{
      ctx.strokeStyle="#ffffff";ctx.lineWidth=3;ctx.strokeRect(6,7,500,114);
      ctx.fillText(s,256,68,470);
    }
    ctx.restore();
  });
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const panels=plates.map(p=>{
    const plane=new PlaneGeometry(p.width*.96,p.height*.87);
    const uv=plane.getAttribute("uv"), row=names.indexOf(p.text);
    for(let i=0;i<uv.count;i++)uv.setY(i,1-(row+.98-.96*uv.getY(i))/names.length);
    return plane.translate(0,0,.024).rotateY(p.yaw).translate(...p.position);
  });
  const geometry=mergeGeometries(panels);
  panels.forEach(p=>p.dispose());
  return {map,geometry};
}

export function DowntownSigns({items,onSelect}:{items:LayoutObject[];onSelect?:(id:string)=>void}){
  const [kit,setKit]=useState<Kit>(simple);
  useEffect(()=>{
    let mounted=true;
    downtownSigns().then(value=>{if(mounted)setKit(value);},()=>{/* Keep readable proxy signs offline. */});
    return ()=>{mounted=false;};
  },[]);
  const plates=useMemo(()=>items.flatMap(plateFor),[items]);
  const text=useMemo(()=>lettering(plates),[plates]);
  useEffect(()=>()=>{text?.map.dispose();text?.geometry.dispose();},[text]);
  const bodies=useMemo(()=>{
    const posts=items.filter(o=>o.piece==="regional-stop");
    const parts=posts.map(o=>{
      const m=new Matrix4().makeRotationY(o.yaw*Math.PI/180);
      const h=o.name.startsWith("Stop · ")?3.36:o.size[1];
      return kit.post.clone().scale(.235,h,.235).applyMatrix4(m).translate(...o.position);
    });
    const boards=plates.map(p=>kit.blade.clone().scale(p.width,p.height,.04).rotateY(p.yaw).translate(...p.position));
    const batch=[...parts,...boards];
    const geometry=batch.length?mergeGeometries(batch):null;
    batch.forEach(mesh=>mesh.dispose());
    return {geometry,posts};
  },[items,kit,plates]);
  useEffect(()=>()=>{bodies.geometry?.dispose();},[bodies]);
  return <group name={kit===simple?"street-sign-proxies":"downtown-street-signs"}>
    {bodies.geometry && <mesh geometry={bodies.geometry} onClick={onSelect?e=>{
      if(e.button!==0 || e.delta>=5 || e.faceIndex==null)return;
      const faces=(kit.post.index?.count??kit.post.attributes.position.count)/3;
      const offset=e.faceIndex-faces*bodies.posts.length;
      const bladeFaces=(kit.blade.index?.count??kit.blade.attributes.position.count)/3;
      const parent=offset<0?bodies.posts[Math.floor(e.faceIndex/faces)]:plates[Math.floor(offset/bladeFaces)];
      if(parent){e.stopPropagation();onSelect(parent.id);}
    }:undefined}><meshStandardMaterial color="#bbc4c8" metalness={.35} roughness={.48} side={DoubleSide}/></mesh>}
    {text && <mesh geometry={text.geometry} name="street-name-lettering">
      <meshBasicMaterial map={text.map} toneMapped={false}/>
    </mesh>}
  </group>;
}
