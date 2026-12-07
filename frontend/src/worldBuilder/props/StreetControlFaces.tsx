import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, MeshBasicMaterial, Shape, SRGBColorSpace } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import type { LayoutObject } from "../document/layoutDocument";
import { streetControls, type StreetControl } from "../roads/streetControls";
import { signalIndication, signalLenses } from "./trafficSignal";

function stopTexture() {
  const canvas=document.createElement("canvas"); canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d")!;
  function octagon(r:number,color:string) {
    ctx.fillStyle=color;ctx.beginPath();
    for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4,x=64+r*Math.cos(a),y=64+r*Math.sin(a);
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.closePath();ctx.fill();
  }
  octagon(66,"#e8e6d9");octagon(62,"#ad2824");
  ctx.fillStyle="white";ctx.font="bold 36px sans-serif";ctx.textAlign="center";ctx.fillText("STOP",64,77);
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;return texture;
}
const yieldPlate=new Shape();
yieldPlate.moveTo(-.51,.30);yieldPlate.lineTo(.51,.30);yieldPlate.lineTo(0,-.52);yieldPlate.closePath();
function yieldTexture() {
  const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d")!;
  function triangle(left:number,top:number,right:number,bottom:number,color:string){
    ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(right,top);ctx.lineTo(64,bottom);ctx.closePath();
    ctx.fillStyle=color;ctx.fill();
  }
  triangle(1,26,127,127,"#eae8de");triangle(3,28,125,124,"#b92d24");triangle(16,36,112,110,"#f2efe4");
  ctx.fillStyle="#ad221f";ctx.textAlign="center";ctx.font="bold 20px sans-serif";ctx.fillText("YIELD",64,62);
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;return texture;
}
function Signal({control,live}:{control:StreetControl;live:boolean}) {
  const materials=useRef<(MeshBasicMaterial|null)[]>([]);
  useFrame(()=>{
    const time=live?vehiclePresentationSeconds(useNetworkStore.getState().snapshot):0;
    const phase=signalIndication(control.group,time);
    signalLenses.forEach((lens,i)=>materials.current[i]?.color.set(phase===lens.indication?lens.color:"#291f17"));
  });
  return <group position={control.anchor} rotation-y={control.facing}>
    <mesh><boxGeometry args={[.52,1.42,.29]}/><meshStandardMaterial color="#4d5146"/></mesh>
    {signalLenses.map((lens,i)=><group key={lens.indication} position={[0,.44-i*.44,.16]}>
      <mesh position={[0,.065,.045]}><boxGeometry args={[.44,.42,.19]}/><meshStandardMaterial color="#393e36"/></mesh>
      <mesh position={[0,0,.145]}><circleGeometry args={[.16,20]}/><meshBasicMaterial
        ref={m=>{materials.current[i]=m;}} toneMapped={false} color="#291f17"/></mesh>
    </group>)}
  </group>;
}
export function StreetControlFaces({items,live}:{items:LayoutObject[];live:boolean}) {
  const heads=useMemo(()=>items.flatMap(streetControls).flatMap(h=>h.rule!=="signal" ? [h] : [h,{...h,
    anchor:[h.anchor[0]-3.1*Math.cos(h.facing),h.anchor[1], h.anchor[2]+3.1*Math.sin(h.facing)] as [number,number,number]}]),[items]);
  const stop=useMemo(()=>heads.some(h=>h.rule==="stop")?stopTexture():null,[heads]);
  const priority=useMemo(()=>heads.some(h=>h.rule==="yield")?yieldTexture():null,[heads]);
  useEffect(()=>()=>stop?.dispose(),[stop]);
  useEffect(()=>()=>priority?.dispose(),[priority]);
  return <group name="street-approach-controls">{heads.map((h,i)=>h.rule==="signal"?<Signal key={i} control={h} live={live}/>:
    <group key={i} position={h.anchor} rotation-y={h.facing}>
      {h.rule==="yield" ? <>
        <mesh position-z={-.025}><extrudeGeometry args={[yieldPlate,{depth:.032,bevelEnabled:false}]}/><meshStandardMaterial color="#989e96"/></mesh>
        <mesh position-z={.031}><planeGeometry args={[1.04,1.04]}/><meshBasicMaterial map={priority} transparent alphaTest={.5}/></mesh>
      </> : <><mesh rotation={[Math.PI/2,Math.PI/8,0]}><cylinderGeometry args={[.59,.59,.045,8]}/><meshStandardMaterial color="#89938b"/></mesh>
      <mesh position-z={.035}><planeGeometry args={[1.22,1.22]}/><meshBasicMaterial map={stop} transparent alphaTest={.5}/></mesh></>}
    </group>)}</group>;
}
