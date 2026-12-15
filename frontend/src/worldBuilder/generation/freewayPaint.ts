import type { LayoutObject, LayoutPart, V3 } from "../document/layoutDocument.ts";
import { excavationRun } from "./excavationProfile.ts";

// A complete stripe is the repeat template. Its physical position preserves
// the alignment's chainage even when this panel streams or exports by itself.
const stripeTemplate="#e7e6d5";
const white="#e8e6d6";
const concrete="#a9a69e";
const finishColors=new Set([white,"#f3f1db","#3a8976","#e9b949","#e3e3d9","#c5c0b5","#94928a","#a3a199","#83827b"]);
export const isRoadFinish=(p:LayoutPart)=>!!p.color && finishColors.has(p.color);
const period=16, stripeLength=4.8;

function stripe(road:LayoutObject, mid:number, run:number, cross:number, color:string):LayoutPart {
  const slab=road.parts[0], axis=slab.rise?0:2, side=2-axis;
  const scale=road.size, position:V3=[0,.517/scale[1],0], size:V3=[1,.018/scale[1],1];
  const gradient=slab.rise ? slab.rise/(scale[0]*slab.size[0]) : 0;
  position[axis]=mid/scale[axis];
  position[side]=cross/scale[side];
  size[axis]=run/scale[axis];size[side]=.12/scale[side];
  position[1]+=gradient*mid;
  return {shape:"box",solid:false,color,position,size,...(gradient?{rise:gradient*run}:{})};
}

export function installFreewayPaint(road:LayoutObject,station:number,lo:number,hi:number,length:number,width:number,median:boolean) {
  const firstFull=Math.ceil((station+lo)/period)*period-station;
  if(firstFull+stripeLength<=hi){
    road.parts.push(stripe(road,firstFull+stripeLength/2-length/2,stripeLength,width*.25,stripeTemplate));
  } else {
    for(let mark=Math.floor((station+lo)/period)*period;mark<station+hi;mark+=period){
      const from=Math.max(lo,mark-station),to=Math.min(hi,mark+stripeLength-station);
      if(to-from<.12)continue;
      for(const side of [-1,1])road.parts.push(stripe(road,(from+to-length)/2,to-from,side*width*.25,white));
    }
  }
  if(!median)return;
  const floor=road.parts[0], axis=floor.rise?0:2, side=2-axis;
  const part:LayoutPart={...floor,position:[...floor.position],size:[...floor.size],color:concrete};
  part.position[1]+=(.25+.43)/road.size[1];
  part.size[1]=.86/road.size[1];part.size[side]=.64/road.size[side];
  road.parts.push(part);
  // The divider always carries the same pair of yellow lines. Export only the
  // permanent collision and reconstruct the lines against its own fitted grade.
  road.parts=road.parts.filter(p=>p.color!=="#e9b949");
}

/** Reconstitute asphalt striping and the flared foot and cap of every barrier
 * as batchable public geometry. The slab and concrete collision never depend
 * on the camera, private art or these extra visual surfaces. */
export function freewaySurfaceParts(item:LayoutObject,base:LayoutPart[]=item.parts):LayoutPart[] {
  // Repeat the non-colliding ribs from the local plate, even when only one
  // streamed span is loaded. Old layouts with explicit ribs stay unchanged.
  if(item.piece==="river-structure" && item.id.startsWith("south-bay-river-girder-") &&
      base.length===1 && base[0].color==="#b6b7b0" && base[0].solid===false) {
    return [...base,...[-.39,0,.39].map((z):LayoutPart=>({
      ...base[0],position:[0,-.31,z],size:[1,.36,.085],color:"#a8a79f",
    }))];
  }
  if(item.piece==="parking-bay" && item.id.startsWith("sd-park-") && base.length===1 && base[0].solid===false) {
    const end=base[0];
    if(item.size[0]<3) {
      // A parallel marker encodes the road grade in its uphill end.
      return [end,{...end,position:[0,.36-end.position[1],-.49]}];
    }
    return [end,...[-.48,.48].map((x):LayoutPart=>({
      ...end,position:[x,.18,0],size:[.027,.09,.98],
    }))];
  }
  if(item.piece!=="excavated-road")return base;
  if(item.id.startsWith("bin-city-") && !base.some(p=>p.color==="#e3e3d9")) {
    const paint=base.find(p=>p.solid===false && p.color==="#e9b949");
    if(paint) {
      const cross=item.parts[0].rise?2:0;
      const edge=item.id==="bin-city-plaza"||item.id==="bin-city-arcade"?3.7:5.17;
      return [...base,...[-edge,edge].map((offset):LayoutPart=>{
        const position:V3=[...paint.position],size:V3=[...paint.size];
        position[cross]=offset/item.size[cross];
        size[cross]=.12/item.size[cross];
        return {...paint,position,size,color:"#e3e3d9"};
      })];
    }
  }
  const marker=base.find(p=>p.color===stripeTemplate && p.solid===false);
  const divider=base.find(p=>p.color===concrete && p.solid!==false);
  if(!marker && !divider)return base;
  const parts=base.filter(p=>p!==marker);
  const floor=item.parts[0], axis=floor.rise?0:2, cross=2-axis;
  if(marker){
    const run=excavationRun(item);
    if(run){
      const half=Math.hypot(run.a[0]-run.b[0],run.a[2]-run.b[2])/2;
      const span=item.size[axis],edges=base.filter(p=>p.color==="#e3e3d9");
      const start=edges.length?Math.max(-half,Math.min(...edges.map(p=>(p.position[axis]-p.size[axis]/2)*span))):-half;
      const end=edges.length?Math.min(half,Math.max(...edges.map(p=>(p.position[axis]+p.size[axis]/2)*span))):half;
      const phase=(marker.position[axis]-marker.size[axis]/2)*span;
      for(let p=phase+Math.floor((start-phase)/period)*period;p<end;p+=period){
        const a=Math.max(start,p),b=Math.min(end,p+stripeLength);
        if(b-a<.12)continue;
        for(const side of [-1,1])parts.push(stripe(item,(a+b)/2,b-a,side*marker.position[cross]*item.size[cross],white));
      }
    }
  }
  if(divider){
    const run=excavationRun(item);
    if(run)for(const side of [-1,1])parts.push(stripe(item,0,Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2]),side*.53,"#e9b949"));
    if(run){
      const length=Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2]);
      const blocks=Math.max(1,Math.round(length/7.6));
      // A single thin band across the sides and cap makes each concrete
      // panel joint readable without introducing a physical lip for tires.
      for(let i=1;i<blocks;i++){
        const mid=length*(i/blocks-.5),width=.052;
        const seam:LayoutPart={...divider,position:[...divider.position],size:[...divider.size],color:"#83827b",solid:false};
        const gradient=divider.rise ? divider.rise/(item.size[axis]*divider.size[axis]) : 0;
        seam.position[axis]=mid/item.size[axis];
        seam.position[1]+=(.615-.43)/item.size[1]+gradient*mid;
        seam.size[axis]=width/item.size[axis];seam.size[cross]=.651/item.size[cross];seam.size[1]=.575/item.size[1];
        if(gradient)seam.rise=gradient*width;
        parts.push(seam);
      }
    }
    for(const [width,y,h,tint] of [[.94,.12,.24,"#94928a"],[.76,.29,.13,"#a3a199"],[.51,.875,.05,"#c5c0b5"]] as const){
      const part:LayoutPart={...divider,position:[...divider.position],size:[...divider.size],color:tint,solid:false};
      part.position[1]+=(y-.43)/item.size[1];part.size[1]=h/item.size[1];part.size[cross]=width/item.size[cross];
      parts.push(part);
    }
  }
  return parts;
}
