import { mastHardware } from "../roads/signalMast";
import type { SignalPart } from "../roads/downtownFixtures";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { InstancedMesh, MathUtils, Mesh, Object3D } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { TrafficSignalLenses } from "./TrafficSignalLenses";
import { streetProp } from "./streetPropCatalog";

const kit = "/models/roads/Downtown_Roadworks.glb";
function usePropMesh(piece:string) {
  const {nodes} = useAssetGLTF(streetProp(piece)?.source??kit, '/draco/');
  const mesh = nodes[streetProp(piece)!.node];
  if (!(mesh instanceof Mesh)) throw Error("Missing street prop: " + piece);
  return mesh;
}

function fittedHead(item: SignalPart) {
  return item.piece==="downtown-signal-head" && !!(item.repeater || item.program || item.id.startsWith("bin-"));
}

function PropBatch({items,onSelect,live}:{live?:boolean;items:SignalPart[];onSelect?:(id:string)=>void}) {
  const source=usePropMesh(items[0].piece), ref=useRef<InstancedMesh>(null);
  const extension=items[0].lampExtension??0;
  const fitted=items[0].piece==="downtown-signal-post" && items[0].parts.length>=3;
  const amber=fittedHead(items[0]);
  const hanging=amber && !items[0].repeater;
  const geometry=useMemo(()=>{
    if(hanging){
      // The stock head has side clips for two rails. Shorten their free
      // ends on suspended heads, retaining the return's two original clips.
      const geo=source.geometry.clone(), pos=geo.getAttribute("position");
      for(let i=0;i<pos.count;i++){
        const y=pos.getY(i);
        if(y<.078 || y>.922)pos.setZ(i,Math.min(pos.getZ(i),-.05));
        if(y<.078)pos.setY(i,.078+(y-.078)*.25);
      }
      geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
      return geo;
    }
    if(!fitted)return source.geometry;
    // Lengthen only the sweep above the pole, preserving the base, shade
    // and bulb dimensions. Coordinates in the Roadworks GLB are normalized.
    const geo=source.geometry.clone(), pos=geo.getAttribute("position");
    const extra=extension/streetProp("downtown-signal-post")!.size[0];
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i);
      // Pull the elbow back over the shaft for a steeper rise, then
      // flatten the sweep into the original shade at the powered lens.
      if(x>-.38 && x<.21) {
        const u=(x+.38)/.59;
        pos.setX(i,-.38+(.59+extra)*u*(.48+.52*u));
        pos.setY(i,pos.getY(i)+.004*Math.sin(Math.PI*u));
      }else pos.setX(i,x+extra*MathUtils.clamp((x+.38)/.59,0,1));
    }
    geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
    return geo;
  },[source,extension,fitted,hanging]);
  useEffect(()=>()=>{if(fitted || hanging)geometry.dispose();},[fitted,hanging,geometry]);
  useLayoutEffect(()=>{
    const mesh=ref.current!;
    const pose=new Object3D();
    items.forEach((item,index)=>{
      pose.position.fromArray(item.position);
      pose.rotation.y=MathUtils.degToRad(item.yaw);
      pose.scale.fromArray(item.size);
      pose.updateMatrix();
      mesh.setMatrixAt(index,pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[items]);
  const tip=streetProp(items[0].piece)?.tip;
  return <><instancedMesh ref={ref} args={[geometry,amber?undefined:source.material,items.length]}
    onClick={onSelect ? e=>{if(e.button===0 && e.delta<5 && e.instanceId!==undefined){e.stopPropagation();onSelect(items[e.instanceId].id);}} : undefined}>
    {amber && <meshStandardMaterial color="#ffb71c" roughness={.53} metalness={.13}/>}
    </instancedMesh>{!live && tip && <LampFaces items={items} tip={tip}/>}
    </>;
}

function LampFaces({items,tip}:{items:LayoutObject[];tip:number[]}) {
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=ref.current;if(!mesh)return;
    const pose=new Object3D();
    items.forEach((o,i)=>{
      const a=o.yaw*Math.PI/180,x=tip[0]*o.size[0],z=tip[2]*o.size[2];
      pose.position.set(o.position[0]+Math.cos(a)*x+Math.sin(a)*z,o.position[1]+tip[1]*o.size[1],o.position[2]-Math.sin(a)*x+Math.cos(a)*z);
      pose.rotation.y=a;pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  },[items,tip]);
  return <instancedMesh ref={ref} args={[undefined,undefined,items.length]}>
    <boxGeometry args={[.36,.065,.58]}/><meshBasicMaterial color="#ffe6ab" toneMapped={false}/>
  </instancedMesh>;
}

/** Each source is loaded independently. A missing GLB only needs colliders for its own placements. */
function streetPropKits(objects: readonly SignalPart[]) {
  const kits = new Map<string, Map<string, LayoutObject[]>>();
  for (const item of objects) {
    const source = streetProp(item.piece)?.source;
    if (!source) continue;
    let kit = kits.get(source);
    if (!kit) kits.set(source, kit = new Map());
    const standalone=(item.piece==="downtown-signal-post" && item.parts.length<3) ||
      (item.piece==="downtown-signal-head" && !fittedHead(item));
    const key=item.repeater ? "return-head" : standalone ? item.piece+"-stock" : item.lampExtension?item.piece+"-"+item.lampExtension:item.piece;
    const batch = kit.get(key);
    if (batch) batch.push(item);
    else kit.set(key, [item]);
  }
  return kits;
}

export function StreetPropInstances({objects,onSelect,renderFallback,live}:{
  live?:boolean; objects:LayoutObject[]; onSelect?:(id:string)=>void; renderFallback:(items:LayoutObject[])=>ReactNode;
}) {
  const kits=useMemo(()=>streetPropKits(objects),[objects]);
  return <>{Array.from(kits, ([source, kit])=>{
    const groups=[...kit.values()], heads=objects.filter(o=>o.piece==="downtown-signal-head" && streetProp(o.piece)?.source===source);
    const fallback=renderFallback(groups.flat());
    // Build the overhead truss only for the fitted mesh. Saved proxy rails stay intact.
    const brackets=groups.flat().filter((o:SignalPart)=>(o.piece==="downtown-signal-post" || o.repeater) && o.parts?.length>1)
      .map(o=>({...o,parts:mastHardware(o)?.parts??o.parts.slice(1)}));
    return <group key={source}>
      <AssetBoundary fallback={fallback}><Suspense fallback={fallback}>
        {!!brackets?.length && renderFallback(brackets)}
        {Array.from(kit,([key,items])=><PropBatch live={live} key={key} items={items} onSelect={onSelect}/>)}
      </Suspense></AssetBoundary>
      {heads.length>0 && <TrafficSignalLenses items={heads} live={live}/>}
    </group>;
  })}</>;
}
function Single({piece}:{piece:string}) {
  const mesh=usePropMesh(piece);
  return <mesh geometry={mesh.geometry} material={mesh.material} dispose={null}/>;
}
export function StreetPropPreview({piece,fallback}:{piece:string;fallback:ReactNode}) {
  return <AssetBoundary fallback={fallback}><Suspense fallback={fallback}><Single piece={piece}/></Suspense></AssetBoundary>;
}
