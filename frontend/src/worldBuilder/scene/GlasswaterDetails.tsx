import {useEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {BufferGeometry,DoubleSide,Float32BufferAttribute,Group} from "three";
import type {LayoutObject} from "../document/layoutDocument";
import {gallerySharks,glassCoursePoint} from "../generation/glasswaterCourse.mjs";

type V3=[number,number,number];
function sharkBody(){
  const vertices:number[]=[];
  const triangle=(a:V3,b:V3,c:V3)=>vertices.push(...a,...b,...c);
  const rings=[[-2.3,.03,.12],[-1.45,.13,.2],[-.4,.43,.43],[.55,.56,.52],[1.25,.42,.38],[1.85,.19,.14],[2.00,.035,.04]];
  const point=(r:number[],i:number):V3=>[r[1]*Math.cos(i*Math.PI/4),r[2]*Math.sin(i*Math.PI/4),r[0]];
  for(let n=1;n<rings.length;n++)for(let i=0;i<8;i++){
    const a=point(rings[n-1],i),b=point(rings[n-1],i+1),c=point(rings[n],i),d=point(rings[n],i+1);
    triangle(a,b,c);triangle(c,b,d);
  }
  triangle([0,.33,-.72],[0,1.12,-.54],[0,.43,.39]);
  triangle([0,.10,-1.85],[0,.89,-2.90],[0,-.13,-2.23]);
  triangle([0,-.13,-1.96],[0,-.58,-2.73],[0,.1,-2.23]);
  for(const s of [-1,1])triangle([s*.33,-.12,-.5],[s*1.3,-.27,-.68],[s*.41,-.05,.57]);
  const mesh=new BufferGeometry();mesh.setAttribute("position",new Float32BufferAttribute(vertices,3));mesh.computeVertexNormals();return mesh;
}
function Shark({anchor,index,geometry}:{anchor:[number,number,number,number];index:number;geometry:BufferGeometry}){
  const group=useRef<Group>(null);
  useFrame(({clock})=>{
    if(!group.current)return;
    const t=clock.elapsedTime*.3+index*1.9;
    const [x,y,z,heading]=anchor,along=4.2*Math.sin(t),across=1.1*Math.cos(t);
    group.current.position.set(x+Math.sin(heading)*along+Math.cos(heading)*across,
      y+.35*Math.sin(t*.82),z+Math.cos(heading)*along-Math.sin(heading)*across);
    group.current.rotation.y=heading+Math.atan2(-1.1*Math.sin(t),4.2*Math.cos(t));
    group.current.rotation.z=.06*Math.sin(t);
  });
  return <group ref={group}><mesh geometry={geometry} dispose={null}>
    <meshStandardMaterial color="#627a83" roughness={.76} side={DoubleSide}/>
  </mesh></group>;
}

export function GlasswaterDetails({objects}:{objects:LayoutObject[]}){
  const slots=useMemo(()=>new Set(objects.filter(o=>o.id.startsWith("south-bay-glass-run-road-"))
    .map(o=>Number(o.id.split("-").at(-1)))),[objects]);
  const shape=useMemo(()=>sharkBody(),[]);useEffect(()=>()=>shape.dispose(),[shape]);
  return <>{gallerySharks.map((anchor,i)=>slots.has(19+i*3)&&<Shark key={i} index={i} anchor={anchor} geometry={shape}/>)}
    {[...slots].filter(i=>i%4===0).map(i=>{
      const p=glassCoursePoint(i),a=glassCoursePoint(i-1),b=glassCoursePoint(i+1);
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);
      return <group key={i} position={p} rotation={[0,yaw,0]}>
        {[-1,1].map(s=><mesh key={s} position={[s*4.25,1.5,0]}><boxGeometry args={[.16,3,.24]}/>
          <meshStandardMaterial emissive={i===36?"#e6b644":"#46b5a7"} color={i===36?"#ffe1a0":"#9be4df"} emissiveIntensity={.7}/>
        </mesh>)}
      </group>;
    })}
  </>;
}
