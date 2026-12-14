import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh, type Mesh } from "three";
import type { V3 } from "../document/layoutDocument";
import { archPoint, type TransitSlot } from "./transitFit";
import type { useTransitArt } from "./useTransitArt";

type Pick={onSelect?:(id:string)=>void};
function Batch({source,slots,onSelect}:Pick & {source:Mesh;slots:TransitSlot[]}){
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=ref.current!,matrix=new Object3D();
    slots.forEach(({at,size,yaw},i)=>{
      matrix.position.fromArray(at);
      matrix.rotation.y=yaw*Math.PI/180;
      matrix.scale.fromArray(size);
      matrix.updateMatrix();
      mesh.setMatrixAt(i,matrix.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[slots]);
  return <instancedMesh name={"Transit "+slots[0].family+" "+source.name} ref={ref}
    args={[source.geometry,source.material,slots.length]} castShadow receiveShadow
    onClick={onSelect?e=>{
      if(e.button!==0 || e.delta>=5 || e.instanceId===undefined)return;
      e.stopPropagation();onSelect(slots[e.instanceId].item.id);
    }:undefined}/>;
}

function Arch({source,path}:{source:Mesh;path:V3[]}){
  const geometry=useMemo(()=>{
    const result=source.geometry.clone();
    const p=result.getAttribute("position");
    for(let i=0;i<p.count;i++)p.setXYZ(i,...archPoint(path,p.getX(i),p.getY(i),p.getZ(i)));
    result.computeVertexNormals();
    result.computeBoundingSphere();
    result.computeBoundingBox();
    return result;
  },[source,path]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="Transit bridge arch" geometry={geometry} material={source.material} castShadow receiveShadow/>;
}

export function TransitMeshes({art,onSelect}:Pick & {art:ReturnType<typeof useTransitArt>}){
  return <>
    {Array.from(art.batches,([source,slots])=>
      <Batch key={source.uuid} source={source} slots={slots} onSelect={onSelect}/>)}
    {art.arch && !!art.path?.length && <Arch source={art.arch} path={art.path}/>}
  </>;
}
