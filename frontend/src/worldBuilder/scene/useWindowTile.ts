import { useEffect, useMemo } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

// A single repeating tile keeps the skyline legible outside the two GLB slots.
// The unpainted area lets the underlying shell retain its authored tint.
function windowTile() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d");
  if(!ctx)return null;
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const x=col*64,y=row*64;
    // Recess shadows and mineral streaks below the sill survive the
    // alpha cutout without adding transparent draws to every floor.
    ctx.fillStyle="#675f54";ctx.fillRect(x+12,y+53,43,4);
    for(let i=0;i<4;i++){
      const len=1+(i*11+col*3+row)%7;
      ctx.fillStyle=i%2?"#8e8272":"#a69d91";
      ctx.fillRect(x+11+i*13,y+55,1,len);
    }
    ctx.fillStyle="#35383d";ctx.fillRect(x+13,y+8,38,47);
    ctx.fillStyle="#bfb5a3";ctx.fillRect(x+14,y+9,36,44);
    const glass=ctx.createLinearGradient(0,y+11,0,y+51);
    glass.addColorStop(0,"#73899a");
    glass.addColorStop(1,"#283b49");
    ctx.fillStyle=(row*3+col*5)%11===0?"#b69b73":glass;
    ctx.fillRect(x+17,y+12,30,39);
    ctx.fillStyle="#263341";ctx.fillRect(x+31,y+12,2,39);ctx.fillRect(x+17,y+23,30,2);
    if((col+row*2)%3===0){
      ctx.fillStyle="#939894";ctx.fillRect(x+17,y+12,30,9);
    }
    ctx.fillStyle="#dbd1c1";ctx.fillRect(x+10,y+52,44,3);
  }
  const map=new CanvasTexture(canvas);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

export function useWindowTile(enabled:boolean){
  const map=useMemo(()=>enabled?windowTile():null,[enabled]);
  useEffect(()=>()=>map?.dispose(),[map]);
  return map;
}
