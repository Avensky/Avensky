import type {LayoutObject,V3} from "../document/layoutDocument.ts";
import {colliderBox} from "../generation/excavation.ts";

// Station zero is the theoretical intersection of the two curb lines.
// Leave a level landing across the whole crosswalk between the two slopes.
export const gridCorner={radius:2.2,near:3.65,far:5.65,bar:6.65,lip:.012,height:.15};
type Axis=readonly [number,number];
const round=(n:number)=>Number(n.toFixed(6));

export function gridCorners(id:string,center:V3,width:number,arms:Axis[]){
  const result:LayoutObject[]=[];
  const {radius:r,height:h}=gridCorner;
  const edge=width/2;
  const at=(x:number,z:number,up:number):V3=>[center[0]+x,center[1]+up,center[2]+z];
  const open=(x:number,z:number)=>arms.some(([u,v])=>u===x && v===z);
  for(const [i,[x,z]] of arms.entries()){
    // Local +X points out of this arm and +Z toward its clockwise neighbour.
    if(!open(-z,x))continue;
    const yaw=Math.atan2(-z,x)*180/Math.PI;
    const corner=colliderBox("bin-horton-return-"+id+"-"+i,"sidewalk",
      at((x-z)*(edge+r/2),(z+x)*(edge+r/2),-.15),[r,.3,r],"#bab4a8",yaw);
    corner.name="Rounded sidewalk corner";
    // Keep pavement under the fillet. Approximate the quarter circle with
    // solid chord bands, with smaller steps at both ends of the sweep.
    corner.parts[0].size[1]=.49;
    corner.parts[0].position[1]=.245;
    corner.parts[0].color="#44484a";
    for(let j=0;j<10;j++){
      const a=j*Math.PI/20,b=(j+1)*Math.PI/20;
      const depth=Math.sin((a+b)/2);
      corner.parts.push({shape:"box",solid:true,
        position:[round(.5-(Math.cos(a)+Math.cos(b))/2),.5,round(.5-depth/2)],
        size:[round(Math.cos(a)-Math.cos(b)),1,round(depth)]});
    }
    result.push(corner);
  }
  // Across the top of a T the two through sidewalks must meet. A single
  // straight raised edge takes the place of both returns on the closed side.
  const stem=arms.find(([x,z])=>!open(-x,-z));
  const [dx,dz]=stem??[0,1], yaw=Math.atan2(dx,dz)*180/Math.PI;
  if(stem){
    const back=colliderBox("bin-horton-back-"+id,"sidewalk",at(-dx*(edge+r/2),-dz*(edge+r/2),-.15),
      [width+2*r,.15+h,r],"#b8afa2",yaw);
    back.name="Continuous sidewalk opposite side street";
    result.push(back);
  }
  // Only connect opposing bike lanes. At a T the uninterrupted side has
  // a solid stripe and the side crossed by turning cars has dashed paint.
  const link=colliderBox("bin-horton-bike-"+id,"lane-paint",center,[width,1,width],"#3a8976",yaw,false);
  link.name=stem?"Bike crossing · T":"Bike crossing · four ways";
  link.parts=[];
  for(const axis of stem?[0]:[0,2])for(const side of [-1,1]){
    // Save one paint envelope per route. The renderer cuts gaps where
    // vehicles cross it, without serializing every individual dash.
    const offset=side*(edge-.86);
    const span=width+2*(gridCorner.near-.18);
    const pos:V3=[0,.023,offset/width];
    const size:V3=[span/width,.008,1.32/width];
    if(axis===2){pos.reverse();size.reverse();}
    link.parts.push({shape:"box",position:pos,size,solid:false});
  }
  result.push(link);
  return result;
}
