import {useRef,useLayoutEffect} from "react";
import {Object3D,type BufferGeometry,type MeshStandardMaterial,type InstancedMesh} from "three";
import type {LayoutObject} from "../document/layoutDocument";
import {works} from "./catalog";
import {useIndustry,install,type useWorksMeshes} from "./privateIndustry";

export function IndustryInstaller(){
  const {busy,error,file}=useIndustry(true);
  return <><label className="ww-field">{busy?"Checking models…":file?works.models.length+" site models installed":"Install Avensky-Industry.glb"}
    <input type="file" disabled={busy} accept=".glb" onChange={e=>{
      const f=e.target.files?.[0];if(f)void install(f);e.target.value="";
    }}/></label>{error&&<p role="alert">{error}</p>}</>;
}

type Pick={onSelect?:(id:string)=>void};
function Placements({items,geometry,material,onSelect}:Pick & {items:LayoutObject[];geometry:BufferGeometry;material:MeshStandardMaterial}){
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=ref.current!,pose=new Object3D();
    items.forEach((o,i)=>{
      pose.position.fromArray(o.position);pose.rotation.y=o.yaw*Math.PI/180;pose.scale.fromArray(o.size);
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  },[items,geometry,material]);
  useLayoutEffect(()=>{
    const mesh=ref.current!;
    return ()=>{mesh.dispose();};
  },[items.length,geometry,material]);
  return <instancedMesh ref={ref} name={items[0].piece} args={[geometry,material,items.length]} dispose={null}
    receiveShadow castShadow onClick={onSelect?e=>{
      if(e.delta<5&&e.instanceId!==undefined){e.stopPropagation();onSelect(items[e.instanceId].id);}
    }:undefined}/>;
}
export function SiteModels({works,onSelect}:Pick & {works:ReturnType<typeof useWorksMeshes>}){
  return <>{works.draw&&Array.from(works.groups,([id,items])=>{
    const geometry=works.draw?.meshes.get(id);
    return geometry&&works.draw?<Placements key={id} items={items} geometry={geometry} material={works.draw.material} onSelect={onSelect}/>:null;
  })}</>;
}
