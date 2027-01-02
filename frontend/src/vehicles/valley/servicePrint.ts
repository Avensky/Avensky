import { CanvasTexture, SRGBColorSpace } from "three";
import type { ValleyService } from "./services.ts";

function seal(ctx:CanvasRenderingContext2D, service:ValleyService) {
  function disk(x:number,y:number,r:number,color:string) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
  }
  const {band,accent}=service;
  disk(0,0,73,band);
  disk(0,0,68,accent);
  disk(0,0,61,band);
  disk(0,0,54,"#fcfcef");
  ctx.fillStyle=band;
  switch (service.id) {
    case "animal":
      for (const x of [-30,-11,11,30]) disk(x,Math.abs(x)>15?-9:-25,9,band);
      ctx.beginPath();
      ctx.moveTo(-23,11);
      ctx.quadraticCurveTo(0,-25,23,11);
      ctx.bezierCurveTo(44,46,10,25,0,29);
      ctx.bezierCurveTo(-10,25,-44,46,-23,11);
      ctx.fill();
      break;
    case "park":
      disk(19,-18,14,accent);
      for (let i=0;i<3;i++) {
        ctx.beginPath();
        ctx.moveTo(-6,-40+18*i);
        ctx.lineTo(-24-7*i,-10+19*i);
        ctx.lineTo(12+7*i,-10+19*i);
        ctx.fill();
      }
      ctx.fillRect(-11,21,10,18);
      break;
    case "parking":
      ctx.font="bold 84px sans-serif";
      ctx.fillText("P",0,30);
      break;
    case "fire":
      ctx.beginPath();
      ctx.moveTo(-9,-43);
      ctx.bezierCurveTo(9,-38,14,-12,10,-8);
      ctx.lineTo(24,-18);
      ctx.bezierCurveTo(57,47,-32,59,-30,8);
      ctx.quadraticCurveTo(-30,-1,-19,-18);
      ctx.lineTo(-15,-2);
      ctx.quadraticCurveTo(-4,-23,-9,-43);
      ctx.fill();
      disk(0,18,12,accent);
  }
}

// The authored second UV set places one side per quarter of the patrol atlas.
// Reflect the stripe on the opposite doors, keeping all lettering upright.
export function servicePrint(service:ValleyService,channel:number) {
  if (typeof document==="undefined") return;
  const canvas=document.createElement("canvas");
  canvas.width=1536;
  canvas.height=1024;
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const {band,accent,label,unit}=service;
  const [title,subtitle]=label.toUpperCase().split(" ");
  for (const side of [1,-1]) {
    ctx.save();
    if (side<0) {
      ctx.translate(canvas.width,512);
      ctx.scale(-1,1);
    }
    for (const [dy,color] of [[15,accent],[0,band]] as const) {
      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.moveTo(371,325+dy);
      ctx.lineTo(446,136+dy);
      ctx.lineTo(988,136+dy);
      ctx.lineTo(1248,83+dy);
      ctx.lineTo(1448,83+dy);
      ctx.lineTo(1448,155+dy);
      ctx.lineTo(1302,155+dy);
      ctx.lineTo(993,325+dy);
      ctx.fill();
    }
    ctx.fillStyle=accent;
    for (const x of [353,382]) {
      ctx.beginPath();
      ctx.moveTo(x,325);
      ctx.lineTo(x+75,136);
      ctx.lineTo(x+57,136);
      ctx.lineTo(x-18,325);
      ctx.fill();
    }
    ctx.scale(side,1);
    ctx.textAlign="center";
    ctx.fillStyle=accent;
    ctx.font="bold 33px sans-serif";
    ctx.fillText("A V E N S K Y",623*side,178,240);
    ctx.fillStyle="#fffef3";
    ctx.font="italic bold 73px sans-serif";
    ctx.fillText(title,623*side,239,320);
    ctx.font="bold 67px sans-serif";
    ctx.fillText(subtitle,623*side,304,333);
    ctx.font="bold 48px sans-serif";
    ctx.fillText(unit,1335*side,137,164);
    ctx.translate(927*side,232);
    seal(ctx,service);
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.channel=channel;
  map.flipY=false;
  map.repeat.y=2;
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
