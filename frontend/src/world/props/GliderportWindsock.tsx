import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, type Mesh } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import type { V3 } from "../../worldBuilder/document/layoutDocument";
import { weatherAt } from "../weather";

function windsockMesh() {
  const p:number[]=[], c:number[]=[], indices:number[]=[];
  const cloth=[new Color("#d56837"),new Color("#efe5cb")];
  for (let band=0;band<5;band++) {
    const base=p.length/3,color=cloth[band%2];
    for(let row=0;row<=1;row++) for(let i=0;i<12;i++) {
      const t=(band+row)/5,a=i*Math.PI/6,r=.37-.22*t;
      p.push(t*2.7,Math.cos(a)*r,Math.sin(a)*r);
      c.push(color.r,color.g,color.b);
    }
    for(let i=0;i<12;i++) {
      const start=base+i,next=base+(i+1)%12;
      indices.push(start,next,start+12,next,next+12,start+12);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));g.setAttribute("color",new Float32BufferAttribute(c,3));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();return g;
}

export function GliderportWindsock({position}:{position:V3}) {
  const ref=useRef<Mesh>(null);
  const geometry=useMemo(() => windsockMesh(),[]);
  const reduced=useMemo(()=>window.matchMedia?.("(prefers-reduced-motion: reduce)"),[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useFrame(({clock,camera})=>{
    const mesh=ref.current;
    if (!mesh) return;
    mesh.visible=(position[0]-camera.position.x)**2+(position[2]-camera.position.z)**2 < 420**2;
    if (!mesh.visible) return;
    const t=vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const wind=weatherAt(t,position[0],position[2]);
    const flutter=reduced?.matches || usePreferencesStore.getState().reducedMotion ? 0 : .038*Math.sin(clock.elapsedTime*5.5);
    mesh.rotation.set(0,-Math.atan2(wind.windZ,wind.windX),-.83/(1+.27*wind.windMps)+flutter,"YXZ");
  });
  return <mesh ref={ref} geometry={geometry} position={position} name="Gliderport windsock">
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.91}/>
  </mesh>;
}
