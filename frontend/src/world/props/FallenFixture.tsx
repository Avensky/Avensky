import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument";
import type { HighwayLamp } from "../../worldBuilder/generation/highwayLamps";
import { streetProp } from "../../worldBuilder/props/streetPropCatalog";

// Short-lived cosmetic proxy. Server removal already owns the gap. Never add
// a second body, or load another GLB while a driver is passing the impact.
export function FallenFixture({item, start}: {item: LayoutObject; start: number}) {
  const root = useRef<Group>(null);
  const [w,h,d] = item.size;
  const post = item.parts[0];
  const x = w*post.position[0], z = d*post.position[2];
  const height = h*post.size[1];
  const [dx,y,dz] = "lensOffset" in item ? (item as HighwayLamp).lensOffset :
    item.piece==="harbor-lamp" ? streetProp(item.piece)!.tip!.map((v,i)=>v*item.size[i]-[x,0,z][i]) :
    item.parts.at(-1)!.position.map((v,i)=>v*item.size[i]-[x,0,z][i]);
  const reach = Math.hypot(dx,dz);
  const arm = Math.atan2(dx,dz);
  const marker = item.piece==="pass-marker";
  const head: V3 = marker ? [w,.14*h,d] : [.3,h*.023,.58];
  useFrame(()=>{
    const node = root.current;
    if (!node) return;
    const t = Math.max(0,(performance.now()-start)/1000);
    const f = Math.min(1,t/Math.sqrt(h*.145));
    node.rotation.x = -(Math.PI/2)*(.25*f+.75*f*f);
    node.position.y = .5*post.size[2]*d*f - Math.max(0,t-3)*1.5;
  });
  // Rotate away from the light arm around the pole's own ground contact.
  return <group name="fallen-fixture" position={item.position} rotation={[0,item.yaw*Math.PI/180,0]}>
    <group position={[x,0,z]} rotation={[0,arm,0]}>
      <group ref={root}>
        <mesh position={[0,height/2,0]}>
          <boxGeometry args={[w*post.size[0],height,d*post.size[2]]}/><meshStandardMaterial color={item.color}/>
        </mesh>
        {reach>0 && <mesh position={[0,height,reach/2]}>
          <boxGeometry args={[.108,.13,reach]}/><meshStandardMaterial color={item.color}/>
        </mesh>}
        <mesh position={[0,y,reach]}><boxGeometry args={head}/><meshStandardMaterial color="#34383b"/></mesh>
      </group>
    </group>
  </group>;
}
