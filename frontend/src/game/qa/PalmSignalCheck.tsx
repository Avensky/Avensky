import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GridHelper, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from "three";
import west from "../../../../avenlab-server/src/world/palmWest.json";
import station from "../../../../avenlab-server/src/world/palmStation.json";
import { avenueGrade, samplePalm } from "../../world/palmAvenue";
import { buildBackdrop } from "../../world/regionalBackdrop";
import { palmCrossing } from "../../world/palmCrossing";
import { detailPalmMaterials } from "../../world/palmMaterials";
import { palmMedians } from "../../world/palmMedians";
import { createPalmSigns } from "../../world/palmSigns";
import { palmSidewalk } from "../../world/palmSidewalk";
import { createPalmSignalCycle, palmAspect, palmOffset, palmSignalSites, saturnAspect } from "../../world/palmSignalCycle";
import { palmStation } from "../../world/palmStation";
import { createPalmStreetlights } from "../../world/palmStreetlights";
import { palmStreetBlocks } from "../../world/palmStreets";
import { palmWest } from "../../world/palmWest";
import { palmDividerBlock, palmEarlyBays } from "../../worldBuilder/roads/palmMedians";
import { northExits } from "../../worldBuilder/roads/lotExit";
import { saturnQueue, saturnSouth, saturnStop } from "../../worldBuilder/roads/saturnApproach";
import { daylight, surfaceMaterials } from "./palmViewScene";
import "./palmSignalCheck.css";

const { north, south, saturn } = palmSignalSites;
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
const {from,to}=palmDividerBlock();
const midpoint=(from+to)/2;
const [,level,axis]=samplePalm(west.sections,midpoint);
const divider:Stop={x:midpoint,y:level,z:axis,name:"16th St – Saturn Blvd",lights:false};
const dividerStops=west.junctions.filter(j=>["16th","Thermal","18th","Saturn"].includes(j.name));
// Keep all three pockets in one loaded street sector while switching cameras.
const bayCenter=(palmEarlyBays[0].x+palmEarlyBays.at(-1)!.x)/2;
const [,bayGrade,bayAxis]=samplePalm(west.sections,bayCenter);
const early:Stop={x:bayCenter,y:bayGrade,z:bayAxis,name:"Palm Avenue",lights:false};
const saturnIndex=stops.findIndex(stop=>stop.x===saturn);
const headings=["Northbound","Southbound","Eastbound","Westbound"] as const;
type Heading=typeof headings[number];
const movements=[["left","←","Left"],["through","↑","Through"],["right","→","Right"]] as const;

// Eye in a through lane behind each stop bar, target between the far-side
// poles, horizontal room for the two faces on narrow portrait screens.
const saturnViews={
  Northbound:{eye:[saturn+saturnStop(saturnSouth)[1],saturnSouth.stop+3],target:[saturn,14628],halfWidth:13.6},
  Southbound:{eye:[saturn+saturnStop(saturnQueue)[1],saturnQueue.stop-3],target:[saturn,14691],halfWidth:13.3},
  Eastbound:{eye:[6486,14673],target:[6527.2,14671.75],halfWidth:10.5},
  Westbound:{eye:[6529,14652.62],target:[6489.1,14650.8],halfWidth:16.2},
} as const;

// Use the same generated sectors as Free Drive without opening a game socket.
function Intersection({stop,high,heading,seconds,position=midpoint,bay}:{
  stop:Stop;high:boolean;heading:Heading;seconds:number;position?:number;bay?:typeof palmEarlyBays[number];
}) {
  const {get,invalidate,size}=useThree();
  const tick=useRef<((seconds:number)=>boolean)|null>(null);
  const {x,y,z}=stop;
  const section=x>7238?"station":x>6600?"bridge":x>6200?"saturn":"west";
  useLayoutEffect(()=>{
    const {scene}=get();
    const life=new AbortController();
    const lights=createPalmSignalCycle(life.signal);
    const lamps=createPalmStreetlights(scene,life.signal);
    const materials=surfaceMaterials(),release=detailPalmMaterials(materials);
    const sky=daylight(scene);
    const layers=section==="station"?palmStation():[
      ...palmSidewalk(),
      ...(section==="west"?[]:palmCrossing()),
      ...(section==="bridge"?[]:[...palmWest(),...palmMedians()]),
    ];
    if(section==="west" || section==="saturn") {
      for(const block of palmStreetBlocks(true).blocks.values()) {
        if(Math.abs(block.x+160-x)<(stop===divider?510:345) && Math.abs(block.z+160-z)<345)
          layers.push(...block.build(true,false));
      }
    }
    // Fit regional relief to the cut around the featured approaches.
    if(x===saturn || stop===divider || stop===early) {
      const earth=layers.map(l=>l.layer===5?{...l,reliefGround:true}:l);
      layers.push(...buildBackdrop(Math.round(x/64)*64,Math.round(z/64)*64,[earth],stop===divider));
    }
    lights.replace("preview",layers);
    // The signal pole ends at the socket. Free Drive instances its upper
    // streetlamp separately, including the curved arm and the luminaire.
    lamps.replace(section==="bridge" || section==="saturn" ? "palm-crossing" : "palm-"+section,layers);
    lamps.tick(x,z,0);
    const fallback=async()=>undefined;
    createPalmSigns(scene,life.signal,invalidate,fallback,fallback).replace("palm-preview",layers);
    // Continue beyond the local cut with a neutral surface.
    const base=new Mesh(new PlaneGeometry(800,800),new MeshBasicMaterial({color:0xb2a783}));
    base.rotation.x=-Math.PI/2;
    base.position.set(x,-2,z);
    const grid=new GridHelper(800,80,0xa89e7d,0xaba17e);
    grid.position.set(Math.round(x/10)*10,-1.95,Math.round(z/10)*10);
    grid.visible=x!==saturn && stop!==divider && stop!==early;
    scene.add(base,grid);
    const meshes=layers.map(({geometry,layer})=>{
      const mesh=new Mesh(geometry,lights.materialFor(geometry)??materials[layer-1]);
      scene.add(mesh);
      return mesh;
    });
    tick.current=lights.tick;
    const center=new Vector3(x,y,z);
    sky.update(center,center,0);
    // A short phone screen needs a higher camera to see both crosswalks.
    // Keep the far end of this inspection view out of the distance haze.
    if(stop===divider || stop===early)scene.fog=null;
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
  },[get,section,x,y,z,stop,invalidate]);
  useLayoutEffect(()=>{
    const {camera}=get();
    if(!(camera instanceof PerspectiveCamera))return;
    const tall=size.width<size.height;
    camera.clearViewOffset();
    camera.up.set(0,1,0);
    camera.near=(stop===divider || bay) && high?10:.2;
    camera.fov=high?53:tall?56:36;
    if(bay) {
      const {width:w,height:h}=size;
      const {x:crossing,dir,reach,taper}=bay;
      if(high) {
        // Portrait follows the driver. Landscape keeps north up.
        const center=crossing-dir*reach/2;
        const [,grade,crown]=samplePalm(west.sections,center);
        const span=Math.max(155,tall?h-255:w-56);
        const scale=Math.max((reach+32)/span,46/Math.max(100,tall?w:h-165));
        const height=scale*h/(2*Math.tan(camera.fov*Math.PI/360));
        if(tall)camera.up.set(dir,0,0);
        else camera.up.set(0,0,-1);
        camera.position.set(center,grade+height,crown);
        camera.lookAt(center,grade,crown);
      } else {
        const eye=crossing-dir*(reach-taper/2+6);
        const [,grade,crown]=samplePalm(west.sections,eye);
        camera.fov=tall?58:38;
        camera.position.set(eye,grade+7.2,crown+dir*4.8);
        camera.lookAt(crossing-dir*21,grade,crown+dir*1.6);
      }
      camera.setViewOffset(w,h,0,tall?38:32,w,h);
    } else if(stop===divider) {
      const {width:w,height:h}=size;
      const [,grade,crown]=samplePalm(west.sections,position);
      camera.fov=48;
      if(high) {
        // Fit the two crosswalks along the longer screen dimension.
        const span=Math.max(160,tall?h-240:w-48);
        const height=((to-from)/2+29)*h/(span*Math.tan(camera.fov*Math.PI/360));
        if(tall)camera.up.set(-1,0,0);
        else camera.up.set(0,0,-1);
        camera.position.set(x,y+height,z);
        camera.lookAt(x,y,z);
      } else {
        camera.position.set(position+17,grade+15,crown-9);
        camera.lookAt(position,grade,crown);
      }
      camera.setViewOffset(w,h,0,tall?34:high?28:50,w,h);
    } else if(high) {
      const dx=heading==="Westbound"?1:heading==="Eastbound"?-1:0;
      const dz=heading==="Northbound"?1:heading==="Southbound"?-1:0;
      if(x===saturn && dx) {
        // Frame the whole turn pocket, including the change from a
        // continuous narrow divider to a wider planted centre.
        camera.position.set(x+24*dx,y+(tall?54:49),z-21*dx);
        camera.lookAt(x-dx*(dx>0?39:43),y+1,z);
      } else {
        camera.position.set(x+34*dx-17*dz,y+(tall?76:56),z+17*dx+34*dz);
        camera.lookAt(x-4*dx,y-9,z-4*dz);
      }
      if(x===saturn) {
        const {width:w,height:h}=size;
        const controls=w<=440?235:h<=530?133:185;
        camera.setViewOffset(w,h,0,controls/2-24,w,h);
      }
    } else if(x===saturn) {
      const {eye:[u,v],target:[a,b],halfWidth}=saturnViews[heading];
      const halfHeight=Math.max(9.5,halfWidth*size.height/size.width);
      camera.fov=2*Math.atan(halfHeight/Math.hypot(a-u,b-v))*180/Math.PI;
      camera.position.set(u,y+2.45,v);
      camera.lookAt(a,y+3.6,b);
    } else {
      camera.position.set(x+32,y+3.3,z-(x>7238?5.4:8.4));
      camera.lookAt(x-4,y+3.25,z-5.5);
    }
    camera.updateProjectionMatrix();
    invalidate();
  },[get,x,y,z,high,heading,size,invalidate,stop,position,bay]);
  useLayoutEffect(()=>{ if(tick.current?.(seconds))invalidate(); },[seconds,stop,invalidate]);
  return null;
}

export default function PalmSignalCheck() {
  const block=location.hash==="#palm-16th-saturn";
  const pockets=location.hash==="#palm-early-lefts";
  const [position,move]=useState(midpoint);
  const direct=headings.find(h=>location.hash==="#palm-saturn-"+h.replace("bound","").toLowerCase());
  const [index,select]=useState(direct?saturnIndex:0);
  const [high,setHigh]=useState(block || pockets), [fast,setFast]=useState(false);
  const [approach,setApproach]=useState<Heading>(direct??"Westbound");
  const [seconds,setSeconds]=useState(direct?palmOffset(saturn)+9:39);
  const bay=pockets?palmEarlyBays[index]:undefined;
  const stop=bay?early:block?divider:stops[index];
  const atSaturn=stop.x===saturn, heading=atSaturn?approach:bay?.dir===1?"Eastbound":"Westbound";
  const travel=heading==="Northbound"?"north":heading==="Southbound"?"south":null;
  useEffect(()=>{ document.getElementById("startup-screen")?.remove(); },[]);
  useEffect(()=>{
    if(block || pockets)return;
    const timer=window.setInterval(()=>setSeconds(t=>t+1),fast?125:1000);
    return ()=>window.clearInterval(timer);
  },[block,pockets,fast]);
  return <main className="palm-inspect" data-saturn={atSaturn}>
    <Canvas flat frameloop="demand" dpr={[1,1.5]} camera={{near:.2,far:3900}} gl={{antialias:true,alpha:false}}>
      <Intersection stop={stop} high={high} heading={heading} seconds={seconds} position={position} bay={bay}/>
    </Canvas>
    <header><div><small>{block?"Palm Avenue · Median":(travel?"Saturn Blvd":"Palm Avenue")+" · "+heading}</small><h1>{bay?"Left onto "+bay.name+" St":travel?"Palm Avenue":stop.name}</h1></div>
      <a href="#reviews" aria-label="Close preview">×</a></header>
    {bay?<section className="palm-divider" aria-label="Early left turns">
      <div className="palm-options">
        {palmEarlyBays.map(({name},i)=><button key={name} aria-pressed={index===i}
          onClick={()=>select(i)}>{name} St</button>)}
      </div>
      <div className="palm-options">
        <button aria-pressed={high} onClick={()=>setHigh(true)}>Overhead</button>
        <button aria-pressed={!high} onClick={()=>setHigh(false)}>Approach</button>
      </div>
      <small>Road preview · No player session</small>
    </section>:block?<section className="palm-divider" aria-label="Palm median">
      <div className="palm-options">
        <button aria-pressed={high} onClick={()=>setHigh(true)}>Full block</button>
        <button aria-pressed={!high} onClick={()=>setHigh(false)}>Close up</button>
      </div>
      {!high && <div className="palm-selector">
        <input type="range" aria-label="Position along median" min={from} max={to} step={.1}
          value={position} onChange={e=>move(e.currentTarget.valueAsNumber)}/>
      </div>}
      <div className="palm-options">{dividerStops.map(({name,x})=>{
        const target=Math.max(from,Math.min(to,x));
        return <button key={name} aria-pressed={!high && Math.abs(target-position)<.05}
          onClick={()=>{move(target);setHigh(false);}}>{name}</button>;
      })}</div>
      <small>Road preview · No player session</small>
    </section>:<section aria-label="Intersection preview">
      <div className="palm-phase">
        {atSaturn ? movements.map(([move,label,description])=>{
          const phase=saturnAspect(travel??move,seconds);
          return <span key={description} aria-label={description+" "+phase}>
            <b data-light={phase}>{label}</b> {phase}
          </span>;
        }) : stop.lights ? <>{["Palm","Cross traffic"].map((label,i)=>{
          const phase=palmAspect(stop.x,i===0,seconds);
          return <span key={label}><i data-light={phase}/>{label} · {phase}</span>;
        })}</> : <span>Side street stop</span>}
      </div>
      <div className="palm-selector">
        <button aria-label="Previous intersection" disabled={!index} onClick={()=>select(index-1)}>‹</button>
        <input type="range" min={0} max={stops.length-1} value={index} aria-label="Palm Avenue intersection"
          aria-valuetext={travel?"Palm Avenue":stop.name} onChange={e=>select(e.currentTarget.valueAsNumber)}/>
        <button aria-label="Next intersection" disabled={index===stops.length-1} onClick={()=>select(index+1)}>›</button>
      </div>
      <div className="palm-options">
        <button aria-pressed={high} onClick={()=>setHigh(!high)}>Overhead</button>
        {atSaturn ? <div className="palm-headings" role="group" aria-label="Approach direction">
          {headings.map(name=><button key={name} aria-label={name} title={name}
            aria-pressed={heading===name} onClick={()=>setApproach(name)}>{name[0]}</button>)}
        </div>
          : <span>{index+1} / {stops.length}</span>}
        <button aria-pressed={fast} onClick={()=>setFast(!fast)}>8× speed</button>
      </div>
      <small>{atSaturn && `${index+1} / ${stops.length} · `}Road preview · No player session</small>
    </section>}
  </main>;
}
