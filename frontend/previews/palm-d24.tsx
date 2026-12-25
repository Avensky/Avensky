import {useLayoutEffect,useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import {Canvas,useThree} from "@react-three/fiber";
import {LayoutInstances} from "../src/worldBuilder/scene/LayoutMeshes";
import {Understorey} from "../src/world/SouthBayGreenCorridors";
import {Suspense} from "react";
import {palmBeds,palmSurface,point,length} from "./palm-surface";

function View({station,mode}:{station:number;mode:string}){
  const {camera,invalidate}=useThree();
  useLayoutEffect(()=>{
    const s=Math.min(length-14,Math.max(14,station));
    const eye=point(s,mode==="West"?-8:8,1.65);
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
      camera.lookAt(...point(s+(mode==="West"?-14:14),mode==="West"?-8:8,1.25));
    }
    invalidate();
  },[camera,station,mode,invalidate]);
  return null;
}
function Review(){
  const [mode,setMode]=useState("9th turn");
  const [design,setDesign]=useState(true);
  const [s,seek]=useState(33);
  const beds=useMemo(palmBeds,[]);
  const layout=useMemo(()=>palmSurface(design),[design]);
  return <>
    <Canvas shadows frameloop={design?"always":"demand"} dpr={[1,1.5]} camera={{near:.08,far:700,fov:56}}>
      <color attach="background" args={["#cdd5df"]}/>
      <fog attach="fog" args={["#cdd5df",150,465]}/>
      <hemisphereLight args={["#fffaf0","#d7dfef",1.65]}/>
      <directionalLight position={[-42,80,-48]} intensity={2.1} castShadow shadow-mapSize={[2048,2048]}
       shadow-camera-left={-135} shadow-camera-right={135} shadow-camera-top={135} shadow-camera-bottom={-135} shadow-camera-far={300}/>
      <LayoutInstances objects={layout.objects} live={design}/>
      {design && <Suspense fallback={null}><Understorey owners={beds} low={false} live/></Suspense>}
      <View station={s} mode={mode}/>
    </Canvas>
    <header><div><small>AVENSKY / WORLD BUILDER</small><b>PALM AVENUE</b>Imperial Beach · 9th to 10th</div>
    <div>USGS 2024 · NAVD88 <b>{(point(s,0)[1]+5).toFixed(2)} m</b>Center profile</div></header>
    <footer>
      {["9th turn","Emory","10th","East","West","Overview","Median"].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);if(m==="9th turn")seek(33);if(m==="Emory")seek(115.5);if(m==="10th")seek(217.5);}}>{m}</button>)}
      <button aria-pressed={design} onClick={()=>setDesign(!design)}>Design overlay {design?"on":"off"}</button>
      <label>9th <input type="range" aria-label="Station from 9th Street" min="14" max={length-14} step=".5" value={s} onChange={e=>{seek(e.target.valueAsNumber);if(!["East","West","Median"].includes(mode))setMode("Median");}}/> 10th · {s.toFixed(1)} m</label>
      <p>Local surface study · 231.5 m estimated span · {design?"Illustrative medians and crossings. Westbound left at 9th only.":"Survey surface with schematic colors."} No through routing.</p>
    </footer>
  </>;
}
createRoot(document.getElementById("root")!).render(<Review/>);