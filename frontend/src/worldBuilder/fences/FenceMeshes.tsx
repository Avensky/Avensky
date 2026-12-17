import { useLayoutEffect, useMemo, useRef } from "react";
import { InstancedMesh, Matrix4, Vector3 } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import type { FenceKit } from "./privateKit";
import { commitInstanceTransforms } from "../scene/instanceVisibility";
import { fenceTransforms } from "./fenceTransforms";

export function FenceModel({kit,item,ghost}:{kit:FenceKit;item:LayoutObject;ghost:boolean}) {
  return <>{fenceTransforms(item).map((matrix,i)=><mesh key={i} matrixAutoUpdate={false} matrix={matrix}
    geometry={kit.shapes.get(item.piece)!}>
    <meshStandardMaterial map={kit.texture} metalness={.32} roughness={.54}
      transparent={ghost} opacity={ghost ? .55 : 1} color={ghost?"#60e0bd":"white"}/>
  </mesh>)}</>;
}
type Entry={id:string;matrix:Matrix4};
type Select={onSelect?:(id:string)=>void;hiddenIds?:ReadonlySet<string>};
function Batch({items,kit,id,onSelect,hiddenIds}:{items:Entry[];kit:FenceKit;id:string}&Select) {
  const mesh=useRef<InstancedMesh>(null);
  const visibility=useRef<ReturnType<typeof commitInstanceTransforms>>(null);
  const tracksVisibility=hiddenIds!==undefined;
  useLayoutEffect(()=>{
    const instance=mesh.current!;
    items.forEach((entry,i)=>instance.setMatrixAt(i,entry.matrix));
    visibility.current=commitInstanceTransforms(instance,tracksVisibility?items.map(entry=>entry.id):undefined);
  },[items,tracksVisibility]);
  useLayoutEffect(()=>{
    visibility.current?.setHidden(hiddenIds);
  },[items,hiddenIds,tracksVisibility]);
  return <instancedMesh ref={mesh} args={[kit.shapes.get(id)!,undefined,items.length]}
    receiveShadow onClick={onSelect ? e=>{
      if (e.button===0 && e.delta<5 && e.instanceId!==undefined) {
        const selected=items[e.instanceId].id;
        if (hiddenIds?.has(selected)) return;
        e.stopPropagation();
        onSelect(selected);
      }
    } : undefined}>
    <meshStandardMaterial map={kit.texture} metalness={.32} roughness={.54}/>
  </instancedMesh>;
}
export function FenceInstances({objects,kit,exclude,onSelect,hiddenIds}:{
  objects:LayoutObject[];kit:FenceKit;exclude:string|null;
}&Select) {
  // Keep every fitted segment at its authored index through damage and repair.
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
  return <>{batches.map(([id,items])=><Batch key={id} id={id} items={items} kit={kit} hiddenIds={hiddenIds} onSelect={onSelect}/>)}</>;
}
