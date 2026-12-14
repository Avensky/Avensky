import { californiaHead, californiaMast } from "./californiaSignalGeometry";
import { curbRepeaters } from "../roads/downtownFixtures";
import type { SignalPart } from "../roads/downtownFixtures";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { DoubleSide, InstancedMesh, MathUtils, Mesh, Object3D } from "three";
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

type BatchProps={live?:boolean; items:SignalPart[]; onSelect?:(id:string)=>void};

function SignalBatch({items,onSelect}:BatchProps) {
  const first=items[0], post=first.piece==="downtown-signal-post";
  const geometry=useMemo(()=>post ? californiaMast(first) : californiaHead(!!first.repeater),[first,post]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <Batch items={items} onSelect={onSelect} geometry={geometry}>
    <meshStandardMaterial color={post?"#abb4b9":"#202529"} metalness={post?.36:.12}
      roughness={post?.52:.69} side={DoubleSide}/>
  </Batch>;
}

function PropBatch(props:BatchProps) {
  const source=usePropMesh(props.items[0].piece);
  return <Batch {...props} geometry={source.geometry} material={source.material}/>;
}

function Batch({items,onSelect,live,geometry,material,children}:BatchProps & {
  geometry:Mesh["geometry"]; material?:Mesh["material"]; children?:ReactNode
}) {
  const ref=useRef<InstancedMesh>(null);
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
  return <><instancedMesh ref={ref} args={[geometry,material,items.length]}
    onClick={onSelect ? e=>{if(e.button===0 && e.delta<5 && e.instanceId!==undefined){e.stopPropagation();onSelect(items[e.instanceId].id);}} : undefined}>
    {children}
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
  const fixtures=new Map<string,SignalPart[]>();
  const heads:SignalPart[]=[];
  for (const item of [...objects,...curbRepeaters(objects)]) {
    const post=item.piece==="downtown-signal-post" && item.parts?.[2]?.solid===false;
    const head=item.piece==="downtown-signal-head";
    if(head)heads.push(item);
    if(post || (head && (item.repeater || item.program || item.id.startsWith("bin-")))){
      const key=post ? [item.size.join(","),item.lampExtension,item.parts[2].size[0],
        item.parts[2].position[1],item.name.startsWith("Signal · ")].join("/") :
        item.repeater?"curb":"overhead";
      const batch=fixtures.get(key);
      if(batch)batch.push(item);else fixtures.set(key,[item]);
      continue;
    }
    const source = streetProp(item.piece)?.source;
    if (!source) continue;
    let kit = kits.get(source);
    if (!kit) kits.set(source, kit = new Map());
    const key=item.piece;
    const batch = kit.get(key);
    if (batch) batch.push(item);
    else kit.set(key, [item]);
  }
  return {kits,fixtures,heads};
}

export function StreetPropInstances({objects,onSelect,renderFallback,live}:{
  live?:boolean; objects:LayoutObject[]; onSelect?:(id:string)=>void; renderFallback:(items:LayoutObject[])=>ReactNode;
}) {
  const {kits,fixtures,heads}=useMemo(()=>streetPropKits(objects),[objects]);
  return <>
    {Array.from(fixtures,([key,items])=><SignalBatch key={key} items={items} onSelect={onSelect}/>)}
    {Array.from(kits, ([source, kit])=>{
      const fallback=renderFallback([...kit.values()].flat());
      return <AssetBoundary key={source} fallback={fallback}><Suspense fallback={fallback}>
        {Array.from(kit,([key,items])=><PropBatch live={live} key={key} items={items} onSelect={onSelect}/>)}
      </Suspense></AssetBoundary>;
    })}
    {heads.length>0 && <TrafficSignalLenses items={heads} live={live}/>}
  </>;
}
function Single({piece}:{piece:string}) {
  const mesh=usePropMesh(piece);
  return <mesh geometry={mesh.geometry} material={mesh.material} dispose={null}/>;
}
export function StreetPropPreview({piece,fallback}:{piece:string;fallback:ReactNode}) {
  return <AssetBoundary fallback={fallback}><Suspense fallback={fallback}><Single piece={piece}/></Suspense></AssetBoundary>;
}
