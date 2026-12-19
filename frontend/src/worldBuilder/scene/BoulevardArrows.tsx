import {useMemo,useEffect} from "react";
import {BufferGeometry,Float32BufferAttribute,DoubleSide} from "three";
import type {LayoutObject} from "../document/layoutDocument";
import {profilePoint,roadProfile} from "../roads/roadProfiles";
import {scenicJunction} from "../roads/scenicBoulevard";

// Paint all arrows in one pass. The turn arrowhead points along the exit,
// independently of the placement's world yaw.
export function BoulevardArrows({items}:{items:LayoutObject[]}){
  const geometry=useMemo(()=>{
    const vertices:number[]=[];
    const spec=roadProfile(scenicJunction)!;
    for(const item of items)if(item.piece===scenicJunction){
      for(const [x,z] of spec.arms)for(let i=0;i<5;i++){
        const turn=i===0?-1:i===4?1:0;
        const center=spec.median/2+(i+.5)*spec.laneWidth;
        const point=(u:number,v:number)=>{
          const d=35-v,k=center+u;
          vertices.push(...profilePoint(item,spec,[x*d+z*k,spec.pavement+.038,z*d-x*k]));
        };
        const rect=(l:number,r:number,a:number,b:number)=>{
          point(l,a);point(r,a);point(r,b);point(l,a);point(r,b);point(l,b);
        };
        const stem=-turn*.48;
        rect(stem-.17,stem+.17,-2,turn?1.18:.8);
        if(turn){
          rect(stem,.38*turn,.82,1.18);
          point(.32*turn,.12);point(.32*turn,1.88);point(1.25*turn,1);
        }else{
          point(-.83,.7);point(.83,.7);point(0,2.34);
        }
      }
    }
    if(!vertices.length)return;
    return new BufferGeometry().setAttribute("position",new Float32BufferAttribute(vertices,3));
  },[items]);
  useEffect(()=>()=>geometry?.dispose(),[geometry]);
  return geometry?<mesh geometry={geometry}><meshBasicMaterial color="#f5f2df" side={DoubleSide}/></mesh>:null;
}
