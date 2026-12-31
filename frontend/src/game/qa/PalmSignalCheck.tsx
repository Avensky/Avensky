import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GridHelper, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from "three";
import west from "../../../../avenlab-server/src/world/palmWest.json";
import station from "../../../../avenlab-server/src/world/palmStation.json";
import { avenueGrade, samplePalm } from "../../world/palmAvenue";
import { palmCrossing } from "../../world/palmCrossing";
import { detailPalmMaterials } from "../../world/palmMaterials";
import { palmMedians } from "../../world/palmMedians";
import { createPalmSigns } from "../../world/palmSigns";
import { palmSidewalk } from "../../world/palmSidewalk";
import { createPalmSignalCycle, palmAspect, palmSignalSites } from "../../world/palmSignalCycle";
import { palmStation } from "../../world/palmStation";
import { palmStreetBlocks } from "../../world/palmStreets";
import { palmWest } from "../../world/palmWest";
import { northExits } from "../../worldBuilder/roads/lotExit";
import { daylight, surfaceMaterials } from "./palmViewScene";
import "./palmSignalCheck.css";

const { north, south } = palmSignalSites;
const stops = [
  ...station.junctions.map(({x,southName})=>({
    x, y:samplePalm(station.lanes,x)[1], z:station.rail.z, lights:true,
    name:southName==="HARRIS AVE"?"Station / Harris":"Hollister St",
  })),
  ...[north,south].map(x=>({x,y:avenueGrade(x,14659),z:14659,lights:true,
    name:x===north?"I-5 North":"I-5 South"})),
  ...west.junctions.filter(j=>j.x>=west.junctions.find(s=>s.name==="9th")!.x)
    .map(({x,y,z,name,half})=>({x,y,z,name:name+(name==="Saturn"?" Blvd":name==="Thermal"?" Ave":" St"),lights:half>=7})),
  ...northExits.filter(e=>!west.junctions.some(j=>j.x===e.x)).map(({x,name})=>{
    const [,y,z]=samplePalm(west.sections,x);
    return {x,y,z,name:name==="Thermal"?"Thermal north":name+" St",lights:false};
  }),
].sort((a,b)=>b.x-a.x);
type Stop = typeof stops[number];

// Use the same generated sectors as Free Drive without opening a game socket.
function Intersection({stop,high,seconds}:{stop:Stop;high:boolean;seconds:number}) {
  const {scene,get,invalidate,size}=useThree();
  const tick=useRef<((seconds:number)=>boolean)|null>(null);
  const {x,y,z}=stop;
  const section=x>7238?"station":x>6600?"bridge":x>6200?"saturn":"west";
  useLayoutEffect(()=>{
    const life=new AbortController();
    const lights=createPalmSignalCycle(life.signal);
    const materials=surfaceMaterials(),release=detailPalmMaterials(materials);
    const sky=daylight(scene);
    const layers=section==="station"?palmStation():[
      ...palmSidewalk(),
      ...(section==="west"?[]:palmCrossing()),
      ...(section==="bridge"?[]:[...palmWest(),...palmMedians()]),
    ];
    if(section==="west" || section==="saturn") {
      for(const block of palmStreetBlocks(true).blocks.values()) {
        if(Math.abs(block.x+160-x)<345 && Math.abs(block.z+160-z)<345)
          layers.push(...block.build(true,false));
      }
    }
    lights.replace("preview",layers);
    const fallback=async()=>undefined;
    createPalmSigns(scene,life.signal,invalidate,fallback,fallback).replace("palm-preview",layers);
    // Give the isolated road cut a survey grid, separate from the road
    // geometry. The installed terrain remains exclusive to the live room.
    const base=new Mesh(new PlaneGeometry(800,800),new MeshBasicMaterial({color:0x263f49}));
    base.rotation.x=-Math.PI/2;
    base.position.set(x,-2,z);
    const grid=new GridHelper(800,80,0x42616b,0x36525b);
    grid.position.set(Math.round(x/10)*10,-1.95,Math.round(z/10)*10);
    scene.add(base,grid);
    const meshes=layers.map(({geometry,layer})=>{
      const mesh=new Mesh(geometry,lights.materialFor(geometry)??materials[layer-1]);
      scene.add(mesh);
      return mesh;
    });
    tick.current=lights.tick;
    const center=new Vector3(x,y,z);
    sky.update(center,center,0);
    return ()=>{
      tick.current=null;
      life.abort();
      for(const m of meshes) { scene.remove(m); m.geometry.dispose(); }
      base.geometry.dispose();
      base.material.dispose();
      grid.dispose();
      release();
      materials.forEach(m=>m.dispose());
      sky.dispose();
      scene.clear();
    };
  },[scene,section,x,y,z,invalidate]);
  useLayoutEffect(()=>{
    const {camera}=get();
    if(!(camera instanceof PerspectiveCamera))return;
    const tall=size.width<size.height;
    camera.fov=high?53:tall?56:36;
    if(high)camera.position.set(x+34,y+(tall?76:56),z+17);
    else camera.position.set(x+32,y+3.3,z-(x>7238?5.4:8.4));
    camera.lookAt(x-4,y+(high?-9:3.25),z-(high?0:5.5));
    camera.updateProjectionMatrix();
    invalidate();
  },[get,x,y,z,high,size,invalidate]);
  useLayoutEffect(()=>{ if(tick.current?.(seconds))invalidate(); },[seconds,stop,invalidate]);
  return null;
}

export default function PalmSignalCheck() {
  const [index,select]=useState(0), [high,setHigh]=useState(false), [fast,setFast]=useState(false);
  const [seconds,setSeconds]=useState(39);
  const stop=stops[index];
  useEffect(()=>{ document.getElementById("startup-screen")?.remove(); },[]);
  useEffect(()=>{
    const timer=window.setInterval(()=>setSeconds(t=>t+1),fast?125:1000);
    return ()=>window.clearInterval(timer);
  },[fast]);
  return <main className="palm-inspect">
    <Canvas flat frameloop="demand" dpr={[1,1.5]} camera={{near:.2,far:3900}} gl={{antialias:true,alpha:false}}>
      <Intersection stop={stop} high={high} seconds={seconds}/>
    </Canvas>
    <header><div><small>Palm Avenue · Westbound</small><h1>{stop.name}</h1></div>
      <a href="#reviews" aria-label="Close preview">×</a></header>
    <section aria-label="Intersection preview">
      <div className="palm-phase">
        {stop.lights ? <>{["Palm","Cross traffic"].map((label,i)=>{
          const phase=palmAspect(stop.x,i===0,seconds);
          return <span key={label}><i data-light={phase}/>{label} · {phase}</span>;
        })}</> : <span>Side street stop</span>}
      </div>
      <div className="palm-selector">
        <button aria-label="Previous intersection" disabled={!index} onClick={()=>select(index-1)}>‹</button>
        <input type="range" min={0} max={stops.length-1} value={index} aria-label="Palm Avenue intersection"
          aria-valuetext={stop.name} onChange={e=>select(e.currentTarget.valueAsNumber)}/>
        <button aria-label="Next intersection" disabled={index===stops.length-1} onClick={()=>select(index+1)}>›</button>
      </div>
      <div className="palm-options">
        <button aria-pressed={high} onClick={()=>setHigh(!high)}>Overhead</button>
        <span>{index+1} / {stops.length}</span>
        <button aria-pressed={fast} onClick={()=>setFast(!fast)}>8× speed</button>
      </div>
      <small>Road preview · No player session</small>
    </section>
  </main>;
}
