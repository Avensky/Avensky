import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { BoxGeometry, type BufferGeometry, CanvasTexture, InstancedMesh, Object3D, PlaneGeometry, SRGBColorSpace } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import type { WalkFace } from "../roads/downtownFixtures";
import { regionalWalk } from "../roads/regionalSignals";
import { pedestrianHousing } from "./downtownSignKit";
import { profileWalk } from "./trafficSignal";

const proxy=new BoxGeometry();
const columns=16, rows=13, height=2.43;
function makeAtlas(){
  const canvas=document.createElement("canvas");
  canvas.width=columns*112;canvas.height=rows*96;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="#111517";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.lineCap="round";ctx.lineJoin="round";
  function stroke(...points:number[]){
    ctx.beginPath();ctx.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
    ctx.stroke();
  }
  for(let i=0;i<200;i++){
    ctx.save();ctx.translate((i%columns)*112,Math.floor(i/columns)*96);
    ctx.fillStyle=ctx.strokeStyle=i===1?"#ffffff":"#ff7029";
    if(i===1){
      ctx.beginPath();ctx.arc(59,14,8,0,2*Math.PI);ctx.fill();
      ctx.lineWidth=11;stroke(57,30,51,52,71,83);stroke(51,52,43,71,30,82);
      ctx.lineWidth=8;stroke(31,52,38,37,56,29,68,44,80,48);
    }else{
      if(i>=2){
        ctx.font="bold 46px sans-serif";ctx.textAlign="center";
        ctx.fillText(String(Math.floor(i/2)),80,65,56);
        ctx.translate(-3,12);ctx.scale(.60,.74);
      }
      if(i%2===0){
        ctx.lineWidth=10;
        for(const [x,y] of [[37,24],[50,14],[63,10],[76,18]])stroke(x,y,x,55);
        stroke(17,44,32,65,47,75);
        ctx.beginPath();ctx.roundRect(32,36,49,43,14);ctx.fill();
        ctx.fillRect(42,69,28,17);
      }
    }
    ctx.restore();
  }
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;
  return texture;
}
let atlas:CanvasTexture|undefined;

// Two instanced housing/support draws and one merged display per visible tile.
// Only change the UVs for a countdown tick, flash or phase change.
export function PedestrianSignals({faces,live,onSelect}:{
  faces:WalkFace[]; live:boolean; onSelect?:(id:string)=>void;
}){
  const [housing,setHousing]=useState<BufferGeometry>(proxy);
  const supports=useRef<InstancedMesh>(null),boxes=useRef<InstancedMesh>(null);
  const texture=useMemo(()=>atlas??=makeAtlas(),[]);
  useEffect(()=>{
    let mounted=true;
    pedestrianHousing().then(g=>{if(mounted)setHousing(g);},()=>{/* Keep the working proxy. */});
    return ()=>{mounted=false;};
  },[]);
  const screens=useMemo(()=>{
    const parts=faces.map(f=>new PlaneGeometry(.56,.49).translate(.064,height,.16)
      .rotateY(f.yaw).translate(...f.position));
    const geometry=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());
    return {geometry,cells:new Int16Array(faces.length).fill(-1)};
  },[faces]);
  useEffect(()=>()=>screens.geometry.dispose(),[screens]);
  useLayoutEffect(()=>{
    const pose=new Object3D();
    faces.forEach((f,i)=>{
      pose.position.fromArray(f.position);
      pose.rotation.set(0,f.yaw,0);
      pose.position.y+=height;
      if(f.arm){
        pose.translateX(-f.arm/2);
        pose.rotateZ(Math.PI/2);
        pose.scale.set(.093,Math.abs(f.arm),.093);
      }else{
        pose.position.y-=height/2;
        pose.scale.set(.102,height,.102);
      }
      pose.updateMatrix();
      supports.current!.setMatrixAt(i,pose.matrix);
      pose.rotation.set(0,f.yaw,0);
      pose.position.fromArray(f.position);
      pose.position.y+=height;
      pose.scale.set(.78,.69,.30);pose.updateMatrix();
      boxes.current!.setMatrixAt(i,pose.matrix);
    });
    for(const mesh of [supports.current!,boxes.current!]){
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
    }
  },[faces,housing]);
  useFrame(()=>{
    const {map,regionalSignals}=useWorldStore.getState();
    const server=live && map?.map_id==="binational_practice" && map.combat_world_id!=null;
    const now=performance.now(), seconds=live?vehiclePresentationSeconds(useNetworkStore.getState().snapshot):now/1000;
    const uv=screens.geometry.getAttribute("uv");
    faces.forEach((f,i)=>{
      const state=f.site?regionalWalk(f.site,regionalSignals,now,server):profileWalk(f.program!,seconds);
      const cell=state==="wait"?0:state==="walk"?1:2*Math.min(99,state)+Math.floor(now/500)%2;
      if(screens.cells[i]===cell)return;
      screens.cells[i]=cell;
      for(let j=0;j<4;j++)uv.setXY(4*i+j,(cell%columns+(j%2 ? .98 : .02))/columns,
        1-(Math.floor(cell/columns)+(j<2 ? .02 : .98))/rows);
      uv.needsUpdate=true;
    });
  });
  const select=onSelect?(e:ThreeEvent<MouseEvent>)=>{
    if(e.button!==0 || e.delta>=5)return;
    const i=e.instanceId??Math.floor((e.faceIndex??-1)/2);
    if(faces[i]){e.stopPropagation();onSelect(faces[i].id);}
  }:undefined;
  return <group name={housing===proxy?"pedestrian-standins":"downtown-pedestrian-signals"}>
    <instancedMesh ref={supports} args={[undefined,undefined,faces.length]} onClick={select}>
      <cylinderGeometry args={[.5,.5,1,10]}/><meshStandardMaterial color="#747e82"/>
    </instancedMesh>
    <instancedMesh ref={boxes} args={[housing,undefined,faces.length]} onClick={select}>
      <meshStandardMaterial color="#24292c" roughness={.6}/>
    </instancedMesh>
    <mesh name="crosswalk-displays" geometry={screens.geometry} onClick={select}>
      <meshBasicMaterial map={texture} toneMapped={false}/>
    </mesh>
  </group>;
}
