import {TrolleySection} from "./TrolleySection";
import {useState,useEffect,useLayoutEffect,useMemo,useRef} from "react";
import {useFrame} from "@react-three/fiber";
import {Vector3,CanvasTexture,Color,SRGBColorSpace,Object3D,type Group,type InstancedMesh,type MeshBasicMaterial} from "three";
import {vehiclePresentationSeconds} from "../../hooks/usePhysicsInterpolator";
import {useNetworkStore} from "../../store/session/networkStore";
import type {LayoutObject,V3} from "../document/layoutDocument";
import {trackRuns,lengthXZ,lerp} from "../generation/railCrossings";
import {gatePhase,isAutomaticGate,trolleyService} from "./trolleyService";

type Box=[V3,V3,string,number?,number?];
type Service=NonNullable<ReturnType<typeof trolleyService>>;
type Select={onSelect?:(id:string)=>void};
const rad=Math.PI/180;
const clockSeconds=(live:boolean,elapsed:number)=>live?vehiclePresentationSeconds(useNetworkStore.getState().snapshot):elapsed;

function Boxes({boxes}:{boxes:Box[]}){
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=ref.current!,pose=new Object3D(),color=new Color();
    boxes.forEach(([p,size,c,yaw=0,slope=0],i)=>{
      pose.position.fromArray(p);pose.scale.fromArray(size);
      pose.rotation.set(-slope,yaw,0,"YXZ");pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,color.set(c));
    });
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[boxes]);
  return <instancedMesh ref={ref} args={[undefined,undefined,boxes.length]} receiveShadow>
    <boxGeometry/><meshStandardMaterial roughness={.78}/>
  </instancedMesh>;
}

function Sign({label,width,position,white=false}:{label:string;width:number;position:V3;white?:boolean}){
  const texture=useMemo(()=>{
    const canvas=document.createElement("canvas");
    canvas.width=768;canvas.height=128;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle=white?"#f4f5ec":"#145289";ctx.fillRect(0,0,768,128);
    ctx.fillStyle=white?"#21262e":"white";ctx.font="bold 86px sans-serif";ctx.textAlign="center";
    ctx.fillText(label,384,95,725);
    const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;return t;
  },[label,white]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  return <mesh position={position}><boxGeometry args={[width,width/6,.05]}/><meshBasicMaterial map={texture}/></mesh>;
}

function Gate({item,service,live,onSelect}:{item:LayoutObject;service?:Service;live:boolean}&Select){
  const boom=useRef<Group>(null),left=useRef<MeshBasicMaterial>(null),right=useRef<MeshBasicMaterial>(null);
  const crossing=service?.gates.get(item.id),reach=crossing?.reach??5.8;
  const arm=useMemo(()=>{
    const boxes:Box[]=[];
    for(let i=0;i<12;i++)boxes.push([[-(reach-.43)*(i+.5)/12,0,0],[(reach-.43)/12,.18,.12],i%2?"#ec3735":"#faf9e9"]);
    return boxes;
  },[reach]);
  useFrame(({clock})=>{
    const t=clockSeconds(live,clock.elapsedTime);
    const phase=service&&crossing?gatePhase(t,crossing.along,service.state(t)):{angle:Math.PI*.48,lamp:-1};
    boom.current!.rotation.z=-phase.angle;
    left.current!.color.setHex(phase.lamp===0?0xff1722:0x410e12);
    right.current!.color.setHex(phase.lamp===1?0xff1722:0x410e12);
  });
  return <group name={item.id} position={item.position} rotation-y={item.yaw*rad}
    onClick={onSelect?e=>{e.stopPropagation();onSelect(item.id);}:undefined}>
    <group position-x={item.parts[0].position[0]*item.size[0]}>
      <Boxes boxes={[[[0,-.55,0],[1.18,1.1,1.12],"#99998d"],[[0,2.23,0],[.16,4.46,.16],"#a4abb1"],
        [[0,.76,0],[.54,1.52,.62],"#666c72"],[[-.22,1.22,.33],[.62,.32,.28],"#4a5156"],
        [[-reach*.655,.04,2.2],[reach*.55,.016,.38],"#f6f3e3"],[[0,2.66,0],[1.5,.1,.13],"#393d40"]]}/>
      <group ref={boom} position={[-.43,1.22,.4]}><Boxes boxes={arm}/></group>
      {[-1,1].map((d,i)=><group key={d} position={[d*.41,2.66,.18]}>
        <mesh rotation-x={Math.PI/2}><cylinderGeometry args={[.346,.346,.22,20]}/><meshStandardMaterial color="#161920"/></mesh>
        <mesh position-z={.122}><circleGeometry args={[.211,24]}/><meshBasicMaterial ref={i?right:left} toneMapped={false}/></mesh>
      </group>)}
      <group rotation-z={-.5} position-y={3.84}><Sign white label="RAIL      ROAD" width={2.22} position={[0,0,.17]}/></group>
      <group rotation-z={.5} position-y={3.84}><Sign white label="CROSSING" width={2.22} position={[0,0,.24]}/></group>
    </group>
  </group>;
}

function rails(items:LayoutObject[],low:boolean){
  const boxes:Box[]=[];
  for(const {a,b} of trackRuns(items)){
    const span=lengthXZ(a,b),yaw=Math.atan2(b[0]-a[0],b[2]-a[2]),slope=Math.atan2(b[1]-a[1],span);
    const [x,y,z]=lerp(a,b,.5);
    for(const d of [-.74,.74]){
      boxes.push([[x+d*Math.cos(yaw),y+.047,z-d*Math.sin(yaw)],[.105,.055,span/Math.cos(slope)+.3],"#c1c6c7",yaw,slope]);
    }
    if(!low)for(let i=.4;i<span;i+=.86){
      const [u,h,v]=lerp(a,b,i/span);
      boxes.push([[u,h+.012,v],[2.47,.026,.23],"#4c413a",yaw,slope]);
    }
  }
  return boxes;
}

const car:Box[]=[
  [[0,1.44,0],[2.32,2.32,5.84],"#bd222c"],[[0,1.85,0],[2.36,1.02,5.9],"#203540"],
  [[0,2.68,0],[2.34,.18,5.89],"#d7dbda"],[[0,2.87,0],[1.62,.24,3.2],"#879499"],
  [[0,.96,0],[2.35,.13,5.88],"#f8e8bd"],[[0,.24,0],[1.7,.34,4.7],"#222830"],
];
for(const d of [-1,1]){
  car.push([[1.19*d,1.25,0],[.056,2.17,1.29],"#841322"],[[1.224*d,1.25,0],[.03,2.05,1.19],"#c7c9be"],
    [[1.25*d,1.67,0],[.03,.96,1.04],"#1a3039"],[[1.27*d,1.26,0],[.03,2.08,.068],"#4c535a"],
    [[1.18*d,.31,0],[.19,.13,1.33],"#393c40"],[[0,2.21,d*2.97],[1.83,.24,.08],"#151b24"]);
  car.push([[0,1.88,d*2.97],[.09,1.08,.06],"#141a20"]);
  for(const side of [-1,1]){
    car.push([[.81*side,.76,d*2.93],[.31,.16,.06],"#fff1bb"],
      [[1.19*side,1.84,d*2.66],[.08,1.08,.22],"#bb212c"],
      [[1.19*side,1.84,d*1.12],[.08,1.08,.1],"#b7bdba"]);
  }
}
const standard={paint:"#c91c29",wrap:"plain"} as const;
function Shuttle({service,live,visible,low}:{service:Service;live:boolean;visible:Set<string>;low:boolean}){
  const front=useRef<Group>(null),back=useRef<Group>(null);
  const [near,setNear]=useState(false),eye=useMemo(()=>new Vector3(),[]);
  const livery=service.livery??standard;
  const shell=useMemo(()=>car.map(([p,size,c]):Box=>[p,size,c==="#bd222c"||c==="#bb212c"?livery.paint:c]),[livery]);
  useFrame(({clock,camera})=>{
    const {position}=service.state(clockSeconds(live,clock.elapsedTime));
    const joint=service.sample(position);
    const show=visible.has(joint.id);
    camera.getWorldPosition(eye);
    front.current!.parent!.worldToLocal(eye);
    const distance=Math.hypot(eye.x-joint.p[0],eye.y-joint.p[1],eye.z-joint.p[2]);
    const detailed=show&&!low&&distance<(near?130:105);
    if(detailed!==near)setNear(detailed);
    for(const side of [-1,1]){
      const group=side===1?front.current!:back.current!;
      group.visible=show;
      // Aim each rigid section from the common joint to its outer bogie.
      const bogie=service.sample(position+(side===1?6.62:-9.26)).p;
      const a=side===1?joint.p:bogie,b=side===1?bogie:joint.p;
      group.position.fromArray(joint.p);group.position.y+=.071;
      group.rotation.set(-Math.atan2(b[1]-a[1],lengthXZ(a,b)),Math.atan2(b[0]-a[0],b[2]-a[2]),0,"YXZ");
    }
  });
  return <group name="blue-line-shuttle">
    <group ref={front}><TrolleySection name="Front" livery={livery} near={near}
      fallback={<group position-z={6} scale-z={2}><Boxes boxes={shell}/></group>}/></group>
    <group ref={back}><TrolleySection name="Rear" livery={livery} near={near}
      fallback={<group position-z={-7.3} scale-z={2.44}><Boxes boxes={shell}/></group>}/></group>
  </group>;
}

const markings:Box[]=[];
for(const d of [-1,1]){
  for(let i=0;i<=2;i++)markings.push([[d*(1.8+i*2.85),.012,2.2],[.105,.024,4.9],"#f7f2dc"]);
  for(let i=0;i<2;i++)markings.push([[d*(3.225+i*2.85),.09,4.1],[1.8,.18,.2],"#cca945"]);
}
const edge:Box[]=[[[0,.01,2.79],[29.9,.02,.43],"#f5be39"],[[0,.016,2.42],[29.9,.02,.105],"#fff9eb"]];
export function RegionalTransit({items,network,live,low,onSelect}:{
  items:LayoutObject[];network?:LayoutObject[];live:boolean;low:boolean;
}&Select){
  const local=useMemo(()=>items.filter(o=>o.id.startsWith("mts-")),[items]);
  const service=useMemo(()=>local.length?trolleyService(network??local):undefined,[local,network]);
  const visible=useMemo(()=>new Set(local.map(o=>o.id)),[local]);
  const steel=useMemo(()=>rails(local,low),[local,low]);
  if(!local.length)return null;
  return <group name="regional-transit">
    {steel.length>0&&<Boxes boxes={steel}/>}
    {steel.length>0&&service&&<Shuttle service={service} visible={visible} live={live} low={low}/>}
    {local.map(o=>{
      if(isAutomaticGate(o))return <Gate key={o.id} item={o} service={service} live={live} onSelect={onSelect}/>;
      const lot=o.id==="mts-parking",platform=o.id==="mts-platform",bus=o.id.startsWith("mts-bus-");
      if(!lot&&!platform&&!bus&&o.id!=="mts-canopy")return null;
      return <group key={o.id} position={o.position} rotation-y={o.yaw*rad}>
        {lot||platform?<group position-y={o.size[1]}><Boxes boxes={lot?markings:edge}/></group>:
          <Sign label={bus?o.name:"Blue Line  ·  Barrio Logan"} width={4.48} position={[0,2.75,.9]}/>}
      </group>;
    })}
  </group>;
}
