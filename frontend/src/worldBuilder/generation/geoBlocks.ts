import { accessHeadroom, geographicWalkHeight, overlaps, type Site } from "./urbanFootprint.ts";
import { partTransform, pieceById, type LayoutObject } from "../document/layoutDocument.ts";
import { shop } from "./cityParcels.ts";
import { building } from "./downtownBlocks.ts";
import { colliderBox } from "./excavation.ts";
import { fixtureDamage } from "./fixturePieces.ts";
import { geoLandmark } from "./geoLandmarks.ts";

type Point=[number,number];
type Landmark="depot"|"tower"|"museum"|"plaza";

// u,v runs along the frontage. The inward normal is -v,u. Faces are
// oriented consistently so that the local +Z of a storefront faces traffic.
const yaw=(s:Site)=>Math.atan2(s.v,-s.u)*180/Math.PI;
function lot(e:Site,along:number,setback:number,w:number,d:number):Site {
  return {u:e.u,v:e.v,w,d,x:e.x+e.u*along-e.v*(setback+d/2),z:e.z+e.v*along+e.u*(setback+d/2)};
}

function segment([x,z]:Point,[a,b]:Point):Site {
  const w=Math.hypot(a-x,b-z);
  return {x:(x+a)/2,z:(z+b)/2,u:w?(a-x)/w:1,v:w?(b-z)/w:0,w,d:0};
}

function streets(ring:Point[]):Site[] {
  const points=ring.filter(([x,z],i)=>{
    const next=ring[(i+1)%ring.length];
    return x!==next[0] || z!==next[1];
  });
  const area=points.reduce((sum,[x,z],i)=>{
    const [a,b]=points[(i+1)%points.length];
    return sum+x*b-z*a;
  },0);
  if(!area)return [];
  if(area<0)points.reverse();
  return points.map((p,i)=>segment(p,points[(i+1)%points.length]))
    .sort((a,b)=>b.w-a.w || a.x-b.x || a.z-b.z);
}

export function fillBlock(id:string,ring:Point[],height:(x:number,z:number)=>number,seed:number,
    landmark?:Landmark,obstacles:[Point,Point][]=[],aprons:readonly Site[]=[]):LayoutObject[] {
  const edges=streets(ring),taken:Site[]=[],items:LayoutObject[]=[];
  // Spurs may lie inside a face without appearing in its perimeter ring.
  const obstructions=obstacles.map(([a,b])=>segment(a,b));
  let state=seed>>>0;
  for(const c of id)state=Math.imul(state^c.charCodeAt(0),16777619);
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);

  // Point containment alone misses narrow notches. The footprint plus the
  // entire pavement and sidewalk clearance must miss every boundary segment.
  function fits(s:Site) {
    const buffer={...s,w:s.w+16,d:s.d+16};
    let inside=false;
    for(const edge of edges){
      if(overlaps(buffer,edge))return false;
      const dz=edge.v*edge.w/2;
      if((edge.z-dz>s.z)!==(edge.z+dz>s.z) && edge.x+(s.z-edge.z)*edge.u/edge.v>s.x)inside=!inside;
    }
    // The actual junction pad can project beyond the 8 m street buffer
    // on a diagonal. It already includes the landing, so do not pad it again.
    if(!inside || aprons.some(pad=>overlaps(s,pad)))return false;
    const spaced={...s,w:s.w+4.2,d:s.d+4.2};
    return taken.every(other=>!overlaps(spaced,other)) && !obstructions.some(e=>overlaps(buffer,e));
  }

  // Keep the shop floor level and extend the solid foundation down to the
  // lowest corner. The same ground samples drive the street and terrain.
  function place(s:Site,make:(base:number)=>LayoutObject) {
    const ground=[height(s.x,s.z)-.14];
    for(const a of [-s.w/2,s.w/2])for(const b of [-s.d/2,s.d/2])
      ground.push(height(s.x+a*s.u-b*s.v,s.z+a*s.v+b*s.u)-.14);
    const base=Math.max(...ground),o=make(base);
    o.yaw=yaw(s);
    o.position[1]=base;
    // Low trim can cross a walk even when the structural lot fits. Use
    // individual parts so an isolated door does not reserve an entire facade.
    const frontage:Site[]=[];
    for(const part of o.parts){
      const [px,,pz]=part.position,[sw,,sd]=part.size;
      if(Math.abs(px)+sw/2<=.5 && Math.abs(pz)+sd/2<=.5)continue;
      const {position:[x,y,z],size:[w,h,d]}=partTransform(o,part);
      const outline={...s,x,z,w,d};
      const corners=[];
      for(const a of [-w/2,w/2])for(const b of [-d/2,d/2])
        corners.push(height(x+a*s.u-b*s.v,z+a*s.v+b*s.u));
      // Imported walks sit 12 cm above the road. Include decorative
      // geometry within the 3 m access envelope, even without a collider.
      const halfRise=Math.abs(part.rise??0)*o.size[1]/2;
      if(y-h/2-halfRise>=Math.max(...corners)+geographicWalkHeight+accessHeadroom || y+h/2+halfRise<=Math.min(...corners))continue;
      if(!fits(outline))return false;
      frontage.push(outline);
    }
    const slab=o.parts[0],bottom=(slab.position[1]-slab.size[1]/2)*o.size[1];
    const depth=base-Math.min(...ground)+.27;
    if(depth+bottom>0){
      const h=Math.max(.002,(depth+bottom)/o.size[1]);
      o.parts.push({shape:"box",size:[1,h,1],position:[0,bottom/o.size[1]-h/2,0],color:"#897e73",solid:true});
    }
    taken.push(s,...frontage);items.push(o);
    return true;
  }

  // Give the landmark first pick of street frontage, independently of the
  // decoration seed. Smaller lots are tried only if the full site won't fit.
  if(landmark){
    search:for(const [w,d] of [[44,32],[36,28],[30,25],[24,21],[19,17]]){
      for(const e of edges)for(const offset of [0,-.18,.18,-.32,.32]){
        const site=lot(e,offset*e.w,13,w,d);
        if(!fits(site))continue;
        if(place(site,base=>geoLandmark(landmark,id+"-landmark",[site.x,base,site.z],w,d,yaw(site))))break search;
      }
    }
  }

  // Alternate retail and residential frontages. Reuse the textured shop
  // signs, glazing, cornices and window batches of the downtown generator.
  for(const edge of edges){
    const span=edge.w-20, count=Math.min(6,Math.max(1,Math.floor(span/17)));
    if(span<13)continue;
    const pitch=span/count;
    for(let i=0;i<count && items.length<12;i++){
      const along=(i+.5-count/2)*pitch,style=Math.floor(random()*4),retail=random()<.38;
      const width=Math.min(26,pitch-3),depth=retail?20:15+Math.floor(random()*7);
      for(const [w,d] of [[width,depth],[Math.min(14,width),13],[10,10]]){
        const s=lot(edge,along,13,w,d);
        if(!fits(s))continue;
        const key=id+"-lot-"+items.length;
        if(place(s,()=>retail && d===20 ? shop(key,s.x,s.z,1,w,seed) :
          building({id:key,block:id,x:s.x,z:s.z,width:w,depth:d,style,
            height:4+3.4*(2+Math.floor(random()*(landmark?5:10)))})))break;
      }
    }
  }

  const lamp=pieceById("lamp")!;
  for(const edge of edges){
    const count=Math.min(8,Math.floor((edge.w-16)/11));
    for(let i=0;i<count && items.length<48;i++){
      const along=(i+.5-count/2)*(edge.w-16)/count,light=i%3===1;
      const s=lot(edge,along,8.3,light?lamp.size[0]:2.5,light?lamp.size[2]:2.5);
      if(!fits(s))continue;
      const y=height(s.x,s.z)-.4,key=id+"-curb-"+items.length;
      if(light){
        const o=colliderBox(key,"lamp",[s.x,y,s.z],[...lamp.size],lamp.color,yaw(s));
        o.parts=structuredClone(lamp.parts);
        o.name=lamp.label;o.destruction=fixtureDamage("lamp");
        items.push(o);
      }else{
        const tree=colliderBox(key,"street-tree",[s.x,y,s.z],[s.w,5.7+random()*2.6,s.d],
          ["#567941","#748d47","#426c44"][Math.floor(random()*3)],yaw(s),false);
        tree.name="Avenue tree";
        items.push(tree);
      }
      taken.push(s);
    }
  }
  return items;
}
