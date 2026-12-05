import { createRoot } from "react-dom/client";
import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { alpineAlignment } from "../src/worldBuilder/generation/alpineAlignment";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit";
import { ScenicProps, TerrainSurface } from "../src/worldBuilder/scene/LandscapeMeshes";

const params = new URLSearchParams(location.search);
const adaptive = params.get("detail")!=="full";
const outerRidges = params.has("outer"), openForest = params.has("open");
const { objects } = alpineCircuit({seed:41,biome:"forest",levels:2,flicker:false,outerRidges,openForest});
const land = objects.filter(o=>o.terrain);
const pines = objects.filter(o=>o.piece==="scenic-pine");
const rocks = objects.filter(o=>o.piece==="scenic-rock");
const path = alpineAlignment(41);
const frames = 24, warmup = 6;
const blocks = [false,true,true,false];
const output = document.querySelector("pre")!;

export function ForestCheck() {
  const grove = useRef<Group>(null);
  const frame = useRef(0);
  const samples = useRef<{visible:boolean; ms:number; calls:number; triangles:number}[]>([]);
  // Set the camera before the live batches classify trees for this frame.
  useFrame(({camera})=>{
    const block = Math.floor(frame.current/(frames+warmup));
    if (block>=blocks.length) return;
    const i = frame.current%(frames+warmup)-warmup;
    const index = 78+Math.max(i,0);
    const [x,y,z] = path[index], [tx,ty,tz] = path[index+4];
    camera.position.set(x,y+3,z);
    camera.lookAt(tx,ty+2,tz);
  },-1);
  // Keep wind and distance processing mounted even when hiding the draws.
  useFrame(({gl,scene,camera,setFrameloop},dt)=>{
    const block = Math.floor(frame.current/(frames+warmup));
    if (block>=blocks.length) return;
    const i = frame.current++%(frames+warmup)-warmup;
    const visible = blocks[block];
    grove.current!.visible=visible;
    gl.render(scene,camera);
    const {calls,triangles} = gl.info.render;
    if (i>=0) samples.current.push({visible,ms:dt*1000,calls,triangles});
    if (block!==blocks.length-1 || i!==frames-1) return;
    const report = [false,true].map(on=>{
      const group = samples.current.filter(s=>s.visible===on);
      const times = group.map(s=>s.ms).sort((a,b)=>a-b);
      const mean = (key:"calls"|"triangles")=>group.reduce((sum,s)=>sum+s[key],0)/group.length;
      return {forest:on,frames:group.length,calls:mean("calls"),triangles:mean("triangles"),
        median:times[Math.ceil(times.length*.5)-1],p95:times[Math.ceil(times.length*.95)-1]};
    });
    const {width,height} = gl.domElement;
    const mode = [adaptive ? "Adaptive" : "Full detail",outerRidges && "Outer ridges",openForest && "Open forest"]
      .filter(Boolean).join(" · ");
    output.textContent = [mode,`${width}×${height} · ${pines.length} pines · ${rocks.length} rocks`,
      ...report.map(r=>`${r.forest?"On ":"Off"} · ${r.calls.toFixed(1)} calls · ${Math.round(r.triangles)} triangles\nMedian ${r.median.toFixed(1)} ms · p95 ${r.p95.toFixed(1)} ms`)].join("\n");
    output.dataset.report = JSON.stringify(report);
    grove.current!.visible=true;
    gl.render(scene,camera);
    setFrameloop("never");
  },1);
  return <>
    <color attach="background" args={["#a2ccde"]}/>
    <hemisphereLight intensity={1.4}/>
    <directionalLight position={[60,90,45]} intensity={2}/>
    {land.map(item=><group key={item.id} position={item.position} scale={item.size}
      rotation={[0,item.yaw*Math.PI/180,0]}><TerrainSurface item={item} wireframe={false}/></group>)}
    <group ref={grove}>
      <ScenicProps items={pines} pine live adaptive={adaptive}/>
      <ScenicProps items={rocks} pine={false}/>
    </group>
  </>;
}

createRoot(document.querySelector("main")!).render(
  <Canvas dpr={1} gl={{antialias:false}} camera={{fov:65,far:1400}}><ForestCheck/></Canvas>
);
