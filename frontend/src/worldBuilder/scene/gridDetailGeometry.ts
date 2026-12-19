import { islandGarden } from "./islandGarden.ts";
import { Color } from "three";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { gridCorner } from "../roads/gridCorners.ts";

export const isBikeLink=(o:LayoutObject)=>o.piece==="lane-paint" && o.id.startsWith("bin-horton-bike-");
export const isGridReturn=(o:LayoutObject)=>o.piece==="sidewalk" && o.id.startsWith("bin-horton-return-");

// One vertex-colour batch per visible group. Keep triangle ownership so the
// editor can select a curve or marking just like its underlying collider.
export function gridDetails(items:LayoutObject[],low=false,network=items) {
  const backs=items.some(o=>o.piece==="excavated-road" && o.id.startsWith("bin-horton-"))
    ? network.filter(o=>o.id.startsWith("bin-horton-back-")) : [];
  const positions:number[]=[],colors:number[]=[],owners:string[]=[];
  const tint=new Color();
  for(const item of items){
    const garden=item.piece.startsWith("circle-garden-");
    if(!garden && !item.id.startsWith("bin-horton-"))continue;
    const angle=item.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const [w,h,d]=item.size,[x,y,z]=item.position;
    function tri(color:string,a:V3,b:V3,k:V3){
      tint.set(color);
      for(const [u,v,q] of [a,b,k]){
        positions.push(x+c*u+s*q,y+v,z-s*u+c*q);
        colors.push(tint.r,tint.g,tint.b);
      }
      owners.push(item.id);
    }
    function quad(color:string,a:V3,b:V3,k:V3,f:V3){
      tri(color,a,b,k);
      tri(color,a,k,f);
    }
    if(garden){islandGarden(item,low,tri);continue;}
    if(isGridReturn(item)){
      const n=low?10:24;
      const arc=(i:number,inset=0,top=h):V3=>{
        const t=i*Math.PI/(2*n);
        return [w/2-(w-inset)*Math.cos(t),top,d/2-(d-inset)*Math.sin(t)];
      };
      for(let i=0;i<n;i++){
        const a=arc(i),b=arc(i+1),f=arc(i,.18),g=arc(i+1,.18);
        const p=arc(i,0,h/2),q=arc(i+1,0,h/2);
        tri("#44484a",[-w/2,h/2,-d/2],p,q);
        tri(item.color,[w/2,h,d/2],g,f);
        quad("#dfd8c9",a,b,g,f);
        if(!low && (i===8 || i===16)){
          const seam=(step:number,inset:number)=>arc(step,inset,h+.002);
          quad("#968e81",seam(i,0),seam(i+.1,0),seam(i+.1,w),seam(i,w));
        }
        quad("#948e83",a,p,q,b);
      }
    }
    const back=item.id.startsWith("bin-horton-back-");
    if(item.piece==="sidewalk" && (back || item.id.includes("-walk-"))){
      const side=back || item.id.endsWith("-2")?1:-1;
      for(const p of item.parts){
        if(!p.solid || p.size[2]<.999)continue;
        const edge=(end:number,inset:number):V3=>[
          (p.position[0]+end*p.size[0]/2)*w,
          (p.position[1]+p.size[1]/2+end*(p.rise??0)/2)*h+.004,side*(d/2-inset)];
        quad("#dfd8c9",edge(-1,0),edge(-1,.18),edge(1,.18),edge(1,0));
        if(back || p.rise || Math.abs(p.size[0]*w-(gridCorner.far-gridCorner.near))>.001)continue;
        const mx=p.position[0]*w,mz=side*(d/2-.44),top=(p.position[1]+p.size[1]/2)*h+.009;
        function pad(color:string,u:number,v:number,dx:number,dz:number,rise:number){
          const a=mx+u,b=mz+v,k=top+rise;
          quad(color,[a-dx,k,b-dz],[a-dx,k,b+dz],[a+dx,k,b+dz],[a+dx,k,b-dz]);
        }
        pad("#996522",0,0,.93,.32,0);
        pad("#edb738",0,0,.905,.298,.002);
        if(!low)for(let j=-10;j<=10;j++)for(let k=-3;k<=3;k++)
          pad("#bc821e",j*.084,k*.08,.016,.016,.004);
      }
    }
    if(isBikeLink(item)){
      const four=item.parts.length===4;
      for(const p of item.parts){
        const alongX=p.size[0]>p.size[2];
        const lateral=alongX?p.position[2]*d:p.position[0]*w;
        const half=alongX?p.size[0]*w/2:p.size[2]*d/2;
        const edge=alongX?w/2:d/2;
        const band=(a:number,b:number,border=true)=>{
          const height=(p.position[1]+p.size[1]/2)*h;
          const pt=(u:number,v:number):V3=>alongX?[u,height,v]:[v,height,u];
          const fill=(color:string,mid:number,r:number)=>
            quad(color,pt(a,mid-r),pt(b,mid-r),pt(b,mid+r),pt(a,mid+r));
          fill(item.color,lateral,.66);
          if(border)fill("#f5f3e9",lateral-Math.sign(lateral)*.74,.06);
        };
        if(!four && lateral<0){
          band(-half,half);
          continue;
        }
        // Only one route paints each shared square where two paths cross.
        const step=(edge-1.72)/2;
        for(const side of [-1,1]){
          for(const i of [.5,1.5])band((side*i-.305)*step,(side*i+.305)*step);
          if(alongX)band(side*(edge-1.52),side*(edge-.2),!four);
          band(side*(edge+.29),side*half);
        }
      }
    }
    if(item.piece!=="excavated-road")continue;
    for(const p of item.parts){
      if(p.color!=="#3a8976")continue;
      const alongX=p.size[0]*w>p.size[2]*d,span=alongX?p.size[0]*w:p.size[2]*d;
      if(span<9)continue;
      const dir=Math.sign(alongX?p.position[2]:-p.position[0]);
      // Forward and right are in the cyclist's frame. The stencil follows
      // the sloping green panel and always reads from the inbound lane.
      const point=(right:number,forward:number):V3=>{
        const t=dir*(span/2-4+forward);
        return [p.position[0]*w+(alongX?t:-dir*right),
          (p.position[1]+p.size[1]/2)*h+.009+t*(p.rise??0)*h/span,
          p.position[2]*d+(alongX?dir*right:t)];
      };
      const white="#f7f6eb";
      const stroke=(a:number,b:number,u:number,v:number,r=.034)=>{
        const scale=r/Math.hypot(u-a,v-b),dr=(v-b)*scale,df=(a-u)*scale;
        quad(white,point(a-dr,b-df),point(a+dr,b+df),point(u+dr,v+df),point(u-dr,v-df));
      };
      for(const center of [-.305,.305]){
        const n=low?8:16;
        const wheel=(i:number,r:number)=>point(center+r*Math.sin(i*2*Math.PI/n),-.32+1.44*r*Math.cos(i*2*Math.PI/n));
        for(let i=0;i<n;i++)quad(white,wheel(i,.245),wheel(i+1,.245),wheel(i+1,.18),wheel(i,.18));
      }
      stroke(-.31,-.32,-.11,-.32);
      stroke(-.31,-.32,-.18,.15);
      stroke(-.11,-.32,-.205,.26);
      stroke(-.28,.26,-.12,.26);
      stroke(-.18,.13,.155,.13);
      stroke(-.11,-.32,.155,.13);
      stroke(.305,-.32,.105,.36);
      stroke(.105,.36,.26,.36);
      stroke(.26,.36,.26,.25);
      // Project the centreline across the junction. A raised back walk
      // there means this approach can only turn left or right.
      const width=alongX?d:w;
      const distance=width+gridCorner.bar+.48+gridCorner.radius/2;
      const [u,,v]=point(-width/2+.86,4+distance);
      const turn=backs.some(o=>Math.hypot(o.position[0]-x-c*u-s*v,o.position[2]-z+s*u-c*v)<.1);
      if(turn){
        stroke(0,.74,0,1.64,.073);
        stroke(-.32,1.64,.32,1.64,.073);
        for(const side of [-1,1])tri(white,point(side*.25,1.38),point(side*.25,1.9),point(side*.59,1.64));
      }else{
        stroke(0,.74,0,1.65,.074);
        tri(white,point(-.38,1.5),point(.38,1.5),point(0,2.29));
      }
    }
  }
  return {positions,colors,owners};
}
