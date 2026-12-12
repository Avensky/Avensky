import {useFrame} from "@react-three/fiber";
import {useEffect,useMemo,useRef} from "react";
import {DataTexture, Object3D, type InstancedMesh} from "three";
import type {LayoutObject} from "../document/layoutDocument";

const puffs=7;
function plumeMap(){
  const data=new Uint8Array(64*64*4).fill(255);
  for(let i=0;i<4096;i++){
    const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/31;
    data[i*4+3]=Math.round(255*Math.max(0,1-r*r)**3);
  }
  const map=new DataTexture(data,64,64);
  map.needsUpdate=true;
  return map;
}
export function CoolingVapor({towers,animate}:{towers:LayoutObject[];animate:boolean}){
  const ref=useRef<InstancedMesh>(null);
  const map=useMemo(()=>plumeMap(),[]);
  const pose=useMemo(()=>new Object3D(),[]);
  useEffect(()=>()=>map.dispose(),[map]);
  useFrame(({clock,camera})=>{
    const mesh=ref.current!;
    let n=0;
    pose.quaternion.copy(camera.quaternion);
    for(const {position:[x,y,z],size:[w,h,d]} of towers){
      if(Math.hypot(x-camera.position.x,z-camera.position.z)>420)continue;
      for(let i=0;i<puffs;i++){
        const age=((animate?clock.elapsedTime*.12:0)+(i+.5)/puffs)%1;
        pose.position.set(x+h*.39*age*age,y+h*(.99+age*.94),z+Math.sin(age*6)*h*.05);
        pose.scale.setScalar(Math.min(w,d)*(.55+age)*Math.sin(Math.PI*age)**.44);
        pose.updateMatrix();
        mesh.setMatrixAt(n++,pose.matrix);
      }
    }
    mesh.count=n;
    mesh.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh args={[undefined,undefined,towers.length*puffs]} ref={ref} frustumCulled={false} raycast={()=>{}}>
    <planeGeometry/><meshBasicMaterial map={map} transparent opacity={.26} depthWrite={false}/>
  </instancedMesh>;
}
