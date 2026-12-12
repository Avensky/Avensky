import type {LayoutObject, V3} from "../document/layoutDocument.ts";

export const scenicJunction="junction-cross-scenic-6";
export const scenicStreet="section-street-scenic-6";
export const isScenicRoad=(piece:string)=>piece===scenicJunction||piece===scenicStreet;
export const scenicStop=27;
export const scenicWalk=24.5;
type Axis=readonly [number,number];
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid?:boolean)=>void;

// Approach coordinates are metres from the junction and metres to the
// incoming driver's right. Match the straight section at the outer socket.
export function boulevardParts(box:Box,arms:Axis[],junction:boolean,half:number,edge:number,y:number){
  const concrete="#cec9ba",white="#f4f2df",asphalt="#464a4d",green="#268963";
  const start=junction?edge:0;
  if(junction)box(0,y/2,0,edge*2,y,edge*2,asphalt);
  for(const [dx,dz] of arms){
    const slab=(k:number,a:number,b:number,w:number,h:number,color:string,solid=true,base=0)=>
      box(dx*(a+b)/2+dz*k,y+base+h/2,dz*(a+b)/2-dx*k,
        dx?b-a:w,h,dx?w:b-a,color,solid);
    const stripe=(k:number,a:number,b:number,w=.16,color=white)=>slab(k,a,b,w,.022,color,false,.009);
    slab(0,start,half,edge*2,y,asphalt,true,-y);
    // Reclaim the inside of the median for the left pocket. Keep the
    // opposite side planted all the way up to the pedestrian refuge.
    const island=(a:number,b:number,right:number)=>{
      const k=(right-4.75)/2,w=right+4.75;
      slab(k,a,b,w,.15,concrete);
      slab(k,a+.09,b-.09,w-.42,.02,"#757d49",false,.15);
      stripe(right+.11,a,b,.16,"#efbd46");
    };
    if(junction){
      stripe(-4.86,26.5,half,.16,"#efbd46");
      island(26.5,47,1.4);
      for(let i=0;i<6;i++)island(47+i*2.5,49.5+i*2.5,1.4+3.35*(i+1)/6);
      island(62,half,4.75);
      stripe(9.775,scenicStop-.22,scenicStop+.22,16.75);
      for(let i=-13;i<=13;i++)stripe(i*1.5,scenicWalk-1.4,scenicWalk+1.4,.53);
      for(let i=-6;i<=6;i++)stripe(i*3,18.7,20.55,1.48,green);
      for(const k of [4.75,14.8])stripe(k,27,47);
      slab(22,-22.45,-22.25,.2,8,"#929a95");
    }else {island(0,half,4.75);stripe(-4.86,0,half,.16,"#efbd46");}
    for(const side of [-1,1]){
      const curbside=side===1&&junction?62:junction?30:0;
      slab(side*(edge+1.65),junction?26:0,half,3.3,.15,concrete);
      if(junction){
        slab(side*(edge+1.65),side===1?edge:edge+3.3,26,3.3,.035,concrete);
        // The two sidewalk strips meet at the corner. Leave the landing flush.
        slab(side*(edge+1.65),26,27,3.3,.012,"#e1ad45",false,.15);
      }
      stripe(side*19.82,start,half,1.86,green);
      stripe(side*18.32,start,half);
      stripe(side*14.8,curbside,half);
      for(const k of [8.1,11.45])for(let a=junction?29:1;a<half-1;a+=8)
        stripe(side*k,a,Math.min(a+3.3,half));
      for(let a=half-6.4;a>=curbside;a-=6.4)stripe(side*16.48,a,a+.17,3.05);
      for(let a=half-6.5;a>start+5;a-=14){
        slab(side*22,a-1,a+1,1.6,.024,"#68543d",false,.15);
      }
    }
  }
}

// Render planting with the same owner and streaming lifetime as its bed.
// Keep generated vegetation out of the saved object budget.
export function streetPlanting(o:LayoutObject){
  const out:LayoutObject[]=[];
  const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  function plant(x:number,y:number,z:number,h:number,w:number,palm=true){
    const position:V3=[o.position[0]+c*x+s*z,o.position[1]+y,o.position[2]-s*x+c*z];
    out.push({...o,piece:palm?"coastal-feather-palm":"street-tree",size:[w,h,w],
      position,yaw:o.yaw+out.length*137,color:palm?"#ffffff":"#527940",solid:false,parts:[]});
  }
  if(o.id==="mts-platform"||o.id==="mts-platform-opposite"){
    if(o.size[0]>=88)for(const x of [-41,-29,29,41])plant(x,o.size[1],-2,10+x%3,5.4);
  }
  if(isScenicRoad(o.piece)){
    const junction=o.piece===scenicJunction,half=junction?75:21;
    const sx=o.size[0]/(junction?150:41.9),sz=o.size[2]/(half*2),y=.51*o.size[1]/(junction?6.14:1.54);
    for(const [dx,dz] of junction?[[1,0],[-1,0],[0,1],[0,-1]]:[[0,1],[0,-1]]){
      for(let u=half-6.5;u>(junction?26:5);u-=14){
        const mid=junction&&u<62?-1.75:0;
        for(const k of [-22,mid,22]){
          plant((dx*u+dz*k)*sx,y,(dz*u-dx*k)*sz,k===mid?12.8:9.7,6);
        }
        for(const du of [-3.2,3.2])plant((dx*(u+du)+dz*mid)*sx,y,(dz*(u+du)-dx*mid)*sz,1.1,2.4,false);
      }
    }
  }
  return out;
}
