import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedMesh, Matrix4, Vector3 } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import type { FenceKit } from "./privateKit";
import { fenceTransforms } from "./fenceTransforms";

export function FenceModel({kit,item,ghost}:{kit:FenceKit;item:LayoutObject;ghost:boolean}) {
  return <>{fenceTransforms(item).map((matrix,i)=><mesh key={i} matrixAutoUpdate={false} matrix={matrix}
    geometry={kit.shapes.get(item.piece)!}>
    <meshStandardMaterial map={kit.texture} metalness={.32} roughness={.54}
      transparent={ghost} opacity={ghost ? .55 : 1} color={ghost?"#60e0bd":"white"}/>
  </mesh>)}</>;
}
type Entry={id:string;matrix:Matrix4};
type Select={onSelect?:(id:string)=>void};
function Batch({items,kit,id,onSelect}:{items:Entry[];kit:FenceKit;id:string}&Select) {
  const mesh=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const instance=mesh.current!;
    items.forEach((entry,i)=>instance.setMatrixAt(i,entry.matrix));
    instance.instanceMatrix.needsUpdate=true;
    instance.computeBoundingSphere();
  },[items]);
  return <instancedMesh ref={mesh} args={[kit.shapes.get(id)!,undefined,items.length]}
    receiveShadow onClick={onSelect ? e=>{
      if (e.button===0 && e.delta<5 && e.instanceId!==undefined) {
        e.stopPropagation();
        onSelect(items[e.instanceId].id);
      }
    } : undefined}>
    <meshStandardMaterial map={kit.texture} metalness={.32} roughness={.54}/>
  </instancedMesh>;
}
export function FenceInstances({objects,kit,exclude,onSelect}:{
  objects:LayoutObject[];kit:FenceKit;exclude:string|null;
}&Select) {
  const batches=useMemo(()=>{
    const map=new Map<string,Entry[]>();
    for(const o of objects) {
      if (o.id===exclude || !kit.shapes.has(o.piece)) continue;
      const batch=map.get(o.piece) ?? [];
      const world=new Matrix4().makeRotationY(o.yaw*Math.PI/180).scale(new Vector3(...o.size)).setPosition(...o.position);
      for(const m of fenceTransforms(o)) batch.push({id:o.id,matrix:m.premultiply(world)});
      map.set(o.piece,batch);
    }
    return [...map];
  },[objects,kit,exclude]);
  return <>{batches.map(([id,items])=><Batch key={id} id={id} items={items} kit={kit} onSelect={onSelect}/>)}</>;
}
