import { useEffect, useMemo } from "react";
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from "three";
import { partTransform, type LayoutObject } from "../document/layoutDocument";
import { shopFascia, shopStyles } from "../generation/exchangeStreet";

// One shared sheet, one draw for all names and merchandise in the district.
// Each row has a long fascia at the top and a display window underneath.
function shopSheet() {
  const canvas=document.createElement("canvas");
  canvas.width=1024;canvas.height=1024;
  const ctx=canvas.getContext("2d");
  if(!ctx)return null;
  shopStyles.forEach(({sign,accent},row)=>{
    ctx.save();
    ctx.translate(0,row*256);
    ctx.fillStyle=accent;ctx.fillRect(0,0,1024,86);
    ctx.fillStyle="#ffe9be";ctx.textAlign="center";
    ctx.font="bold 66px Georgia, serif";ctx.fillText(sign,512,63,710);
    for(const x of [32,892])ctx.fillRect(x,40,100,3);
    const glass=ctx.createLinearGradient(0,86,0,256);
    glass.addColorStop(0,"#132a35");glass.addColorStop(.46,"#355465");glass.addColorStop(1,"#172939");
    ctx.fillStyle=glass;ctx.fillRect(0,86,1024,170);
    for(let i=0;i<6;i++){
      const x=i*170+85;
      ctx.fillStyle="#ffe9bd";ctx.fillRect(x-29,93,58,4);
      for(let shelf=0;shelf<2;shelf++){
        const y=177+54*shelf;
        ctx.fillStyle="#b18d67";ctx.fillRect(x-78,y,156,5);
        if(row===0){
          for(let k=-1;k<=1;k++){
            const odd=(i+shelf)%2===1;
            ctx.fillStyle=odd?"#bd7849":"#eca65c";
            ctx.beginPath();ctx.ellipse(x+48*k,y-12,odd?15:21,odd?14:10,0,0,2*Math.PI);ctx.fill();
            ctx.fillStyle="#ffe2a5";ctx.fillRect(x+48*k-9,y-18,18,2);
          }
        }else if(row===1){
          ctx.fillStyle=["#dfa460","#7aa7a4","#ba6d59"][(i+shelf)%3];ctx.fillRect(x-48,y-45,96,45);
          ctx.fillStyle="#19212b";ctx.beginPath();ctx.arc(x,y-23,21,0,2*Math.PI);ctx.fill();
          ctx.fillStyle="#f8b66c";ctx.fillRect(x-5,y-28,10,10);
        }else if(row===2){
          for(let k=-1;k<=1;k++){
            ctx.fillStyle=["#e7be77","#d3ded0","#c48e70"][(i+shelf+k+1)%3];
            ctx.fillRect(x+42*k-12,y-29,24,29);ctx.fillRect(x+42*k-8,y-35,16,6);
            ctx.fillStyle="#865f42";ctx.fillRect(x+42*k-7,y-21,14,10);
          }
        }else for(let j=0;j<11;j++){
          const height=23+(j*7+i*3+shelf)%20;
          ctx.fillStyle=["#c97b59","#6c9e98","#d8b36c","#d5d4c2"][(j+shelf+i)%4];
          ctx.fillRect(x-70+j*13,y-height,11,height);
        }
      }
      ctx.fillStyle="#182e38";ctx.fillRect(i*170,86,7,170);
      ctx.fillStyle="rgba(191,221,234,.12)";
      ctx.beginPath();ctx.moveTo(x-18,87);ctx.lineTo(x+55,87);ctx.lineTo(x-8,255);ctx.lineTo(x-78,255);ctx.fill();
    }
    ctx.restore();
  });
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function facadeGeometry(items:LayoutObject[]) {
  const coords:number[]=[],uv:number[]=[],indices:number[]=[],owners:string[]=[];
  for(const o of items){
    const sign=shopFascia(o);
    const row=shopStyles.findIndex(s=>s.accent===sign?.color);
    if(row<0)continue;
    const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    for(const part of o.parts){
      const fascia=part===sign;
      if(!fascia && part.color!=="#35596a")continue;
      const {position:[x,y,z],size:[w,h,d]}=partTransform(o,part);
      const half=fascia?Math.min(w*.495,4.8*o.size[2]/20):w*.496;
      const face=d/2+.012,base=coords.length/3;
      for(const [dx,dy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        coords.push(x+c*dx*half+s*face,y+dy*h*.49,z-s*dx*half+c*face);
        const v=fascia?(dy>0?2:83):(dy>0?88:253);
        uv.push(dx<0?.002:.998,1-(row*256+v)/1024);
      }
      indices.push(base,base+1,base+2,base,base+2,base+3);
      owners.push(o.id);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(coords,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return {geometry,owners};
}

export function ShopFronts({items,onSelect}:{items:LayoutObject[];onSelect?:(id:string)=>void}){
  const map=useMemo(()=>shopSheet(),[]);
  const {geometry,owners}=useMemo(()=>facadeGeometry(items),[items]);
  useEffect(()=>()=>map?.dispose(),[map]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  if(!map || !owners.length)return null;
  return <mesh geometry={geometry} name="Exchange shop windows" onClick={onSelect?e=>{
    if(e.button!==0 || e.delta>=5 || e.faceIndex==null)return;
    e.stopPropagation();onSelect(owners[Math.floor(e.faceIndex/2)]);
  }:undefined}>
    <meshStandardMaterial map={map} roughness={.38} emissive="#ffffff" emissiveMap={map} emissiveIntensity={.24}/>
  </mesh>;
}
