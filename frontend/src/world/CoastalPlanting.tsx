import * as regionalSurvey from "../worldBuilder/generation/binationalGeo";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DoubleSide, Group, InstancedMesh, MeshLambertMaterial, Object3D, Vector3 } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useNetworkStore } from "../store/session/networkStore";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { coastalPlanting, plantingGround, plantingTileSize, type CoastalPlant, type Planting, type Shrub, type ShrubPlant } from "../worldBuilder/generation/coastalPlanting";
import { coastalScrub } from "../worldBuilder/generation/coastalScrub";
import { geographicTreeCanopy } from "../worldBuilder/scene/geographicTreeCanopy";
import { useFoliageAtlas } from "../worldBuilder/scene/foliageAtlas";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { coastalPlantGeometry } from "./coastalPlantGeometry";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets";
import { meadowCell, meadowModels, meadowPath, nearMeadow } from "../worldBuilder/generation/regionalMeadow";
import { RegionalMeadow } from "./RegionalMeadow";
import { weatherAt } from "./weather";

import { usePlantPack } from '../worldBuilder/planting/privatePlants';

const publishedMeadow = (stagingAssetsEnabled ||
  (import.meta.env.DEV && import.meta.env.VITE_LOCAL_MEADOW === "1")) &&
  meadowModels.every(model=>assetAvailable(meadowPath(model)));

const species: CoastalPlant[] = ["agave","sage","buckwheat","poppy","rush"];
const cell = (v:number) => Math.floor(v/plantingTileSize);

function FlowerBed({kind,plants,material}:{kind:CoastalPlant | Shrub; plants:(Planting | ShrubPlant)[]; material:MeshLambertMaterial}) {
  const geometry=useMemo(()=>kind==="chamise" || kind==="laurel-sumac"
    ? geographicTreeCanopy(kind,"middle") : coastalPlantGeometry(kind),[kind]);
  const capacity=2**Math.ceil(Math.log2(Math.max(1,plants.length)));
  const instance=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=instance.current;
    return () => { mesh?.dispose(); };
  },[capacity,geometry,material]);
  useLayoutEffect(()=>{
    const mesh=instance.current;
    if (!mesh) return;
    const transform=new Object3D();
    mesh.count=plants.length;
    plants.forEach((plant,i)=>{
      transform.position.set(plant.x,plant.y,plant.z);
      transform.scale.setScalar(plant.size);
      transform.rotation.y=plant.yaw;
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[plants,capacity,material,geometry]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <instancedMesh ref={instance} args={[geometry,material,capacity]} name={"coastal-garden-"+kind} receiveShadow dispose={null}/>;
}

function ShrubBeds({plants,base}:{plants:ShrubPlant[];base:MeshLambertMaterial}) {
  const atlas=useFoliageAtlas();
  const material=useMemo(()=>{
    const mat=new MeshLambertMaterial({map:atlas,side:DoubleSide,alphaTest:.30,alphaToCoverage:true,
      vertexColors:true,color:"#d7e2bf"});
    mat.onBeforeCompile=base.onBeforeCompile;
    return mat;
  },[atlas,base]);
  useEffect(()=>()=>material.dispose(),[material]);
  const batches=useMemo(()=>({chamise:plants.filter(p=>p.species==="chamise"),
    sumac:plants.filter(p=>p.species==="laurel-sumac")}),[plants]);
  return <><FlowerBed kind="chamise" plants={batches.chamise} material={material}/>
    <FlowerBed kind="laurel-sumac" plants={batches.sumac} material={material}/></>;
}

export function CoastalPlanting({objects,regional=false}:{objects:LayoutObject[];regional?:boolean}) {
  const root=useRef<Group>(null);
  const point=useMemo(()=>new Vector3(),[]);
  const camera=useThree(s=>s.camera);
  const quality=useRenderSettingsStore(s=>s.cityQuality);
  const [cx,cz]=[cell(camera.position.x),cell(camera.position.z)];
  const [focus,setFocus]=useState([cx,cz]);
  const [field,setField]=useState(()=>[Math.floor(camera.position.x/meadowCell),Math.floor(camera.position.z/meadowCell)]);
  const fx=(field[0]+.5)*meadowCell, fz=(field[1]+.5)*meadowCell;
  const touch=useMemo(()=>window.matchMedia?.("(pointer: coarse)").matches ?? false,[]);
  const reduced=useMemo(()=>window.matchMedia?.("(prefers-reduced-motion: reduce)"),[]);
  const {installed}=usePlantPack(regional);
  const meadowEnabled=publishedMeadow || installed;
  const ground=useMemo(()=>plantingGround(objects,regional),[objects,regional]);
  const all=useMemo(()=>regional ? [] : coastalPlanting(objects,ground),[objects,ground,regional]);
  const collectScrub=useMemo(()=>coastalScrub(ground,all,regional ? regionalSurvey : undefined),[ground,all,regional]);
  const shrubs=useMemo(()=>{
    const fast=touch || quality==="fast";
    return collectScrub((focus[0]+.5)*plantingTileSize,(focus[1]+.5)*plantingTileSize,
      fast ? 54 : 88, fast ? 110 : 300);
  },[collectScrub,focus,touch,quality]);
  const visible=useMemo(()=>{
    const x=(focus[0]+.5)*24,z=(focus[1]+.5)*24;
    const distance=touch || quality==="fast" ? 58 : quality==="original" ? 108 : 84;
    const limit=touch || quality==="fast" ? 210 : 480;
    const nearest=all.map(p=>({p,d:(p.x-x)**2+(p.z-z)**2})).filter(({d})=>d<distance**2)
      .sort((a,b)=>a.d-b.d).slice(0,limit);
    const result=new Map(species.map(s=>[s,[] as Planting[]]));
    for (const {p} of nearest) result.get(p.species)!.push(p);
    return result;
  },[focus,all,quality,touch]);
  const {material,motion}=useMemo(()=>{
    const material=new MeshLambertMaterial({side:DoubleSide,vertexColors:true});
    const motion=new Vector3();
    material.onBeforeCompile=shader=>{
      shader.uniforms.plantMotion={value:motion};
      shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
        uniform vec3 plantMotion;`).replace("#include <begin_vertex>",`#include <begin_vertex>
        float height = max(0.0,position.y);
        float gust = 0.77+0.23*sin(plantMotion.z*1.6 + dot(instanceMatrix[3].xz,vec2(.09,.07)));
        vec2 bend = vec2(dot(plantMotion.xy,normalize(instanceMatrix[0].xz)),dot(plantMotion.xy,normalize(instanceMatrix[2].xz)));
        transformed.xz += bend * height * height * gust;`);
    };
    return {material,motion};
  },[]);
  useEffect(()=>()=>material.dispose(),[material]);
  useFrame(({clock})=>{
    if (!root.current) return;
    root.current.worldToLocal(camera.getWorldPosition(point));
    const x=cell(point.x),z=cell(point.z);
    if (x!==focus[0] || z!==focus[1]) setFocus([x,z]);
    if(regional && meadowEnabled){
      const col=Math.floor(point.x/meadowCell), row=Math.floor(point.z/meadowCell);
      if((col!==field[0] || row!==field[1]) && (nearMeadow(fx,fz,34) || nearMeadow((col+.5)*meadowCell,(row+.5)*meadowCell,34)))
        setField([col,row]);
    }
    const still=reduced?.matches || usePreferencesStore.getState().reducedMotion;
    if (still) {motion.set(0,0,0);return;}
    const seconds=vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const weather=weatherAt(seconds,point.x,point.z);
    const bend=Math.min(.011*(1+.22*weather.rain),.21/Math.max(.01,weather.windMps));
    motion.set(weather.windX*bend,weather.windZ*bend,clock.elapsedTime);
  });
  return <group ref={root} name="Coastal roadside gardens">
    {regional && meadowEnabled && nearMeadow(fx,fz,34) &&
      <AssetBoundary resetKey="regional-meadow" fallback={null}>
        <Suspense fallback={null}><RegionalMeadow ground={ground} x={fx} z={fz} base={material} fast={touch || quality==="fast"}/></Suspense>
      </AssetBoundary>}
    <AssetBoundary resetKey="coastal-scrub-atlas" fallback={null}>
      <Suspense fallback={null}><ShrubBeds plants={shrubs} base={material}/></Suspense>
    </AssetBoundary>
    {species.map(kind=><FlowerBed key={kind} kind={kind} plants={visible.get(kind)!} material={material}/>)}
  </group>;
}
