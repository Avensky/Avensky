import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { DoubleSide, Mesh, Object3D, type InstancedMesh } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { geographicTreeCanopy } from "../scene/geographicTreeCanopy";
import { useFoliageAtlas } from "../scene/foliageAtlas";
import { coastalPlantGeometry } from "../../world/coastalPlantGeometry";
import { installedPlant, plantDigest, type PlantModel } from "./catalog";
import { usePlantScene, usePlantPack } from "./privatePlants";
import { specimens, type Specimen } from "./verges";

type Options={local?:boolean;onSelect?:(id:string)=>void};
function Batch({plants,model,installed,onSelect,local}:Options & {plants:Specimen[];model:PlantModel;installed:boolean}) {
  const ref=useRef<InstancedMesh>(null);
  const art=usePlantScene(model,installed);
  const atlas=useFoliageAtlas();
  const woody=["Trees","Shrubs","Hedges"].includes(model.group);
  const proxy=useMemo(()=>{
    if(woody)return geographicTreeCanopy(model.group==="Trees"?model.id:"chamise","coarse");
    const geometry=coastalPlantGeometry(model.group==="Flowers"?"poppy":model.group==="Palms"?"agave":"rush");
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox!;
    geometry.translate(-(min.x+max.x)/2,-min.y,-(min.z+max.z)/2);
    return geometry.scale(1/(max.x-min.x),1/(max.y-min.y),1/(max.z-min.z));
  },[model,woody]);
  useEffect(()=>()=>proxy.dispose(),[proxy]);
  const source=art?.children[0];
  const mesh=source instanceof Mesh?source:null;
  useLayoutEffect(()=>{
    const batch=ref.current!,pose=new Object3D();
    plants.forEach((plant,i)=>{
      if(!local){
        pose.position.fromArray(plant.position);
        pose.rotation.y=plant.yaw*Math.PI/180;
        pose.scale.fromArray(plant.size);
      }
      if(mesh){
        pose.scale.x/=model.size[0];pose.scale.y/=model.size[1];pose.scale.z/=model.size[2];
      }
      pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);
    });
    batch.instanceMatrix.needsUpdate=true;
    batch.computeBoundingSphere();
  },[plants,local,mesh,model]);
  // Keep the instance buffer alive when just its transforms change.
  useLayoutEffect(()=>{
    const batch=ref.current!;
    return ()=>{batch.dispose();};
  },[mesh,proxy,plants.length]);
  return <instancedMesh ref={ref} name={model.id} args={[mesh?.geometry??proxy,mesh?.material,plants.length]}
    receiveShadow castShadow={woody || model.group==="Palms"}
    onClick={onSelect?e=>{
      if(e.button===0 && e.delta<5 && e.instanceId!==undefined){e.stopPropagation();onSelect(plants[e.instanceId].id);}
    }:undefined}>
    {!mesh && <meshLambertMaterial vertexColors side={DoubleSide} map={woody?atlas:null} alphaTest={.36}/>}
  </instancedMesh>;
}

export function PlantInstances({objects,low=false,network,...options}:Options & {objects:LayoutObject[];low?:boolean;network?:LayoutObject[]}) {
  const {count}=usePlantPack();
  const groups=useMemo(()=>{
    const byModel=new Map<PlantModel,Specimen[]>();
    for(const p of specimens(objects,low,network)){
      const list=byModel.get(p.model)??[];
      list.push(p);byModel.set(p.model,list);
    }
    return Array.from(byModel);
  },[objects,low,network]);
  return <>{groups.map(([model,plants])=><Batch key={model.id+plantDigest(model,count)+String(installedPlant(model,count))} {...options}
    plants={plants} model={model} installed={installedPlant(model,count)}/>)}</>;
}
