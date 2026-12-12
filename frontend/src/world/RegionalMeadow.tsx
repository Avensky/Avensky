import { usePlantPack, usePlantScene } from "../worldBuilder/planting/privatePlants";
import { plantModel } from "../worldBuilder/planting/catalog";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Color, DoubleSide, InstancedMesh, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D } from "three";
import type { Group } from "three";
import { meadowModels, regionalMeadow, type MeadowModel, type MeadowPlant } from "../worldBuilder/generation/regionalMeadow";
import type { plantingGround } from "../worldBuilder/generation/coastalPlanting";

type DriftProps={model:MeadowModel; plants:MeadowPlant[]; base:MeshLambertMaterial};
function Drift(props:DriftProps) {
  const {installed}=usePlantPack();
  const scene=usePlantScene(plantModel("plant-"+props.model)!,installed);
  return scene?<Stand {...props} scene={scene}/>:null;
}
function Stand({scene,model,plants,base}:DriftProps & {scene:Group}) {
  const mesh=useMemo(()=>{
    const source=scene.children[0];
    if(!(source instanceof Mesh) || !(source.material instanceof MeshStandardMaterial) || !source.material.map)
      throw new Error("Invalid regional meadow mesh");
    const mat=new MeshLambertMaterial({map:source.material.map,alphaTest:source.material.alphaTest,side:DoubleSide});
    mat.onBeforeCompile=base.onBeforeCompile;
    const batch=new InstancedMesh(source.geometry,mat,plants.length);
    batch.name="regional-meadow-"+model;
    batch.receiveShadow=true;
    const t=new Object3D(), tint=new Color();
    plants.forEach(({x,y,z,yaw,size,straw},i)=>{
      t.position.set(x,y-.10*size,z);
      t.rotation.y=yaw;
      t.scale.setScalar(size);
      t.updateMatrix();
      batch.setMatrixAt(i,t.matrix);
      // Preserve the flower heads while drying the grasses in broad swaths.
      tint.setRGB(1.5+straw*4.7,1.16+.68*straw,.88+.34*straw);
      if(model===meadowModels[2]) tint.setRGB(1.4,1.3,1.1);
      batch.setColorAt(i,tint);
    });
    batch.computeBoundingSphere();
    return batch;
  },[model,plants,scene,base]);
  useLayoutEffect(()=>()=>{mesh.dispose();mesh.material.dispose();},[mesh]);
  return <primitive object={mesh} dispose={null}/>;
}

export function RegionalMeadow({ground,x,z,base,fast}:{
  ground:ReturnType<typeof plantingGround>; x:number; z:number; base:MeshLambertMaterial; fast:boolean
}) {
  const collect=useMemo(()=>regionalMeadow(ground),[ground]);
  const [plants,setPlants]=useState<MeadowPlant[]>([]);
  useEffect(()=>{
    const job=collect(x,z,fast?17:34,fast?300:1650);
    let frame=0;
    function advance(){
      const stop=performance.now()+(fast?1:2);
      do {
        const next=job.next();
        if(next.done){setPlants(next.value);return;}
      } while(performance.now()<stop);
      frame=requestAnimationFrame(advance);
    }
    frame=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(frame);
  },[collect,x,z,fast]);
  const groups=useMemo(()=>{
    return meadowModels.map(model=>({model,plants:plants.filter(p=>p.model===model)}));
  },[plants]);
  return <>{groups.map(g=>g.plants.length>0 && <Drift key={g.model} {...g} base={base}/>)}</>;
}
