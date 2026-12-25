import {useLayoutEffect,useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import {Canvas,useThree} from "@react-three/fiber";
import {LayoutInstances} from "../src/worldBuilder/scene/LayoutMeshes";
import {Understorey} from "../src/world/SouthBayGreenCorridors";
import {Suspense} from "react";
import {palmBeds,palmSurface,point,length} from "./palm-surface";

import {useGLTF} from "@react-three/drei";
import {Box3,CanvasTexture,SRGBColorSpace,Vector3} from "three";
import {useEffect} from "react";
import {SceneryVisualFromScene} from "../src/worldBuilder/props/StagingSceneryMeshes";
import {stagingSceneryFor} from "../src/worldBuilder/props/stagingScenery";
import type {LayoutObject,V3} from "../src/worldBuilder/document/layoutDocument";

declare const __PALM_LOCAL_MODELS__: boolean;
const localModels=typeof __PALM_LOCAL_MODELS__!=="undefined" && __PALM_LOCAL_MODELS__;
const birch="stage-tree-birch-1", palm="coastal-feather-palm";
function GreenPack({url,placements}:{url:string;placements:{position:V3;size:V3;yaw:number}[]}){
  const {scene}=useGLTF(url);
  const fitted=useMemo(()=>{
    const bounds=new Box3().setFromObject(scene,true);
    const offset=bounds.getCenter(new Vector3());
    offset.y=bounds.min.y;
    const size=bounds.getSize(new Vector3());
    return placements.map(p=>{
      const model=scene.clone(true);
      model.traverse(o=>{o.castShadow=true;o.receiveShadow=true;});
      return {model,p,scale:new Vector3(...p.size).divide(size),offset:offset.clone().negate()};
    });
  },[scene,placements]);
  return <>{fitted.map(({model,p,scale,offset},i)=>
    <group key={i} position={p.position} rotation={[0,p.yaw,0]} scale={scale} dispose={null}>
      <group position={offset}><primitive object={model}/></group>
    </group>)}</>;
}

function LocalPlanting({objects,beds}:{objects:LayoutObject[];beds:ReturnType<typeof palmBeds>}){
  const gltf=useGLTF("private-birch-view.glb");
  const palms=useMemo(()=>objects.filter(o=>o.piece===palm).map(o=>({...o,yaw:o.yaw*Math.PI/180})),[objects]);
  const shrubs=useMemo(()=>beds.flatMap(b=>b.shrubs),[beds]);
  return <>
    <GreenPack url="private-helios5-view.glb" placements={palms}/>
    <GreenPack url="private-helios12-view.glb" placements={shrubs}/>
    {objects.filter(o=>o.piece===birch).map((o,i)=>
      <group key={o.id} position={o.position} scale={o.size} rotation={[0,o.yaw*Math.PI/180,0]}>
        <SceneryVisualFromScene gltf={gltf} definition={stagingSceneryFor(birch)!} live treeShadows phase={i/8}/>
      </group>)}
  </>;
}

function Blade({name,y,angle}:{name:string;y:number;angle:number}){
  const map=useMemo(()=>{
    const canvas=document.createElement("canvas");
    canvas.width=512;canvas.height=96;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#046249";ctx.fillRect(0,0,512,96);
    ctx.strokeStyle="#fff";ctx.lineWidth=3;ctx.strokeRect(5,5,502,86);
    ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="bold 68px Arial";ctx.fillText(name,256,71,480);
    const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;texture.anisotropy=4;
    return texture;
  },[name]);
  useEffect(()=>()=>map.dispose(),[map]);
  return <group position={[0,y,0]} rotation={[0,angle,0]}>
    <mesh><boxGeometry args={[2.1,.39,.055]}/><meshStandardMaterial color="#046249"/></mesh>
    {[-1,1].map(d=><mesh key={d} position={[0,0,d*.029]} rotation={[0,d===1?0:Math.PI,0]}>
      <planeGeometry args={[2.1,.39]}/><meshBasicMaterial map={map}/></mesh>)}
  </group>;
}
function StreetNames(){
  return <>{["9th St","Emory St","10th St"].map((name,i)=>[-1,1].map(side=>
    <group key={side+name} position={point([0,115.5,length][i],side*18.6)}>
      <mesh position={[0,1.7,0]}><cylinderGeometry args={[.048,.048,3.4,12]}/><meshStandardMaterial color="#737e82"/></mesh>
      <Blade name={name} y={2.9} angle={Math.PI/2}/>
      <Blade name="Palm Ave" y={3.31} angle={0}/>
    </group>))}</>;
}

function View({station,mode}:{station:number;mode:string}){
  const {camera,invalidate}=useThree();
  useLayoutEffect(()=>{
    const s=Math.min(length-14,Math.max(14,station));
    const eye=point(s,mode==="West"?-8:8,1.28);
    if(mode==="9th turn") {
      camera.position.set(...point(72,-3.8,9));
      camera.lookAt(...point(33,-1.4));
    } else if(mode==="Emory" || mode==="10th") {
      const x=mode==="Emory"?115.5:223;
      camera.position.set(...point(x-16,18,42));
      camera.lookAt(...point(x,0));
    } else if(mode==="Overview") {
      camera.position.set(-155,102,100);
      camera.lookAt(-16,1,0);
    } else if(mode==="Median") {
      camera.position.set(...point(s,5,5));
      camera.lookAt(...point(s+6,0));
    } else {
      camera.position.set(...eye);
      camera.lookAt(...point(s+(mode==="West"?-14:14),mode==="West"?-8:8,1.05));
    }
    invalidate();
  },[camera,station,mode,invalidate]);
  return null;
}
function Review(){
  const [mode,setMode]=useState("East");
  const [design,setDesign]=useState(true);
  const [s,seek]=useState(22);
  const beds=useMemo(palmBeds,[]);
  const layout=useMemo(()=>palmSurface(design),[design]);
  const fixtures=useMemo(()=>localModels?layout.objects.filter(o=>o.piece!==palm && o.piece!==birch):layout.objects,[layout]);
  return <>
    <Canvas shadows frameloop={design?"always":"demand"} dpr={[1,1.5]} camera={{near:.08,far:700,fov:56}}>
      <color attach="background" args={["#cdd5df"]}/>
      <fog attach="fog" args={["#cdd5df",150,465]}/>
      <hemisphereLight args={["#fffaf0","#d7dfef",1.65]}/>
      <directionalLight position={[-42,80,-48]} intensity={2.1} castShadow shadow-mapSize={[2048,2048]}
       shadow-camera-left={-135} shadow-camera-right={135} shadow-camera-top={135} shadow-camera-bottom={-135} shadow-camera-far={300}/>
      <LayoutInstances objects={fixtures} live={design}/>
      {design && <Suspense fallback={null}>{localModels?<LocalPlanting objects={layout.objects} beds={beds}/>:<Understorey owners={beds} low={false} live/>}</Suspense>}
      {design && <StreetNames/>}
      <View station={s} mode={mode}/>
    </Canvas>
    <header><div><small>AVENSKY / WORLD BUILDER</small><b>PALM AVENUE</b>Imperial Beach · 9th St · Emory St · 10th St</div>
    <div>USGS 2024 · NAVD88 <b>{(point(s,0)[1]+5).toFixed(2)} m</b>Center profile</div></header>
    <footer>
      {["9th turn","Emory","10th","East","West","Overview","Median"].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);if(m==="East")seek(22);if(m==="West")seek(201);if(m==="9th turn")seek(33);if(m==="Emory")seek(115.5);if(m==="10th")seek(217.5);}}>{m==="East"?"Drive east":m==="West"?"Drive west":m==="Emory"?"Emory St":m==="10th"?"10th St":m==="9th turn"?"9th St turn":m}</button>)}
      <button aria-pressed={design} onClick={()=>setDesign(!design)}>Design overlay {design?"on":"off"}</button>
      <label>9th <input type="range" aria-label="Station from 9th Street" min="14" max={length-14} step=".5" value={s} onChange={e=>{seek(e.target.valueAsNumber);if(!["East","West","Median"].includes(mode))setMode("Median");}}/> 10th · {s.toFixed(1)} m</label>
      <p>{localModels?"Local Birch 1 + Helios 05 / 12":"Catalog preview"} · 231.5 m estimated span · {design?"Illustrative medians and crossings. Westbound left at 9th only.":"Survey surface with schematic colors."} No through routing.</p>
    </footer>
  </>;
}
createRoot(document.getElementById("root")!).render(<Review/>);