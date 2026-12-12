import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Group, InstancedMesh, Object3D, type BufferGeometry, type Material } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { assetUrl, assetAvailable } from "../../assets/runtimeAssets";
import type { LayoutObject } from "../document/layoutDocument";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { GarageGLTFLoader } from "./garageLoader";
import { modelAsset, modelVisible, type ModelAsset } from "./modelCatalog";
import { modelDraws, releaseModelDraws, type ModelDraw } from "./modelDraws";
import { cityScenePool } from "./cityScenePool";
import { cityModelDigest } from "./triCityImport";

// Active camera bands own scene references. The last instance releases its
// source, normalized draws, merged buffers, materials and embedded textures.
const watchScene = cityScenePool<Group>();
const cache = new WeakMap<Object3D, {draws:readonly ModelDraw[];owned:BufferGeometry[]}>();
function pierDraws(scene: Object3D, asset: NonNullable<ReturnType<typeof modelAsset>>) {
  const retained = cache.get(scene);
  if (retained) return retained.draws;
  const groups = new Map<string, ModelDraw[]>();
  for (const draw of modelDraws(scene,asset)) {
    const attributes = Object.entries(draw.geometry.attributes).map(([name,a]) => `${name}:${a.itemSize}:${a.normalized}`).sort().join(";");
    const key = `${draw.role}:${draw.material.uuid}:${attributes}:${!!draw.geometry.index}`;
    const rows = groups.get(key) ?? [];
    rows.push(draw); groups.set(key,rows);
  }
  const owned:BufferGeometry[]=[];
  const draws = [...groups.values()].flatMap(rows => {
    if (rows.length === 1) return rows;
    const geometry = mergeGeometries(rows.map(row => row.geometry));
    if(geometry)owned.push(geometry);
    return geometry ? [{...rows[0],geometry}] : rows;
  });
  cache.set(scene,{draws,owned});
  return draws;
}

function releasePierScene(scene:Group) {
  cache.get(scene)?.owned.forEach(geometry=>geometry.dispose());
  cache.delete(scene); releaseModelDraws(scene); releaseLocalScene(scene);
}

function usePierScene(source:ModelAsset["lods"][number]) {
  const key=assetAvailable(source.url) ? source.sha256 : undefined;
  const [ready,setReady]=useState<{key:string;scene?:Group}>();
  useEffect(()=>{
    if(!key)return;
    return watchScene(key,async signal=>{
      const response=await fetch(assetUrl(source.url),{signal,credentials:"same-origin"});
      if(!response.ok)throw Error("Pier model unavailable");
      const bytes=await response.arrayBuffer();
      if(await cityModelDigest(bytes)!==source.sha256)throw Error("Pier model revision mismatch");
      signal.throwIfAborted();
      return (await new GarageGLTFLoader().parseAsync(bytes,"")).scene;
    },releasePierScene,scene=>setReady({key,scene}));
  },[key,source]);
  return ready?.key===key ? ready?.scene : undefined;
}

/** The selected editor object already carries its placement transform. */
export function LandingStageVisual({item,fallback}:{item:LayoutObject;fallback:ReactNode}) {
  const asset=modelAsset(item.model!.asset)!;
  const scene=usePierScene(asset.lods[0]);
  const draws=useMemo(()=>scene ? pierDraws(scene,asset) : undefined,[scene,asset]);
  if(!draws)return fallback;
  return <group dispose={null}>{draws.filter(draw=>modelVisible(draw.role,item.model!)).map((draw,i)=>
    <mesh key={i} name={"prefab-visual-"+draw.role} geometry={draw.geometry} material={draw.material} receiveShadow/>
  )}</group>;
}

function DrawInstances({items,geometry,material,onSelect}: {
  items: LayoutObject[]; geometry: BufferGeometry; material: Material; onSelect?: (id:string) => void;
}) {
  const ref = useRef<InstancedMesh>(null);
  const capacity = 2 ** Math.ceil(Math.log2(Math.max(1,items.length)));
  useLayoutEffect(() => {
    const mesh = ref.current!;
    return () => { mesh.dispose(); };
  },[geometry,material,capacity]);
  useLayoutEffect(() => {
    const mesh = ref.current!, transform = new Object3D();
    items.forEach((item,i) => {
      transform.position.fromArray(item.position);
      transform.rotation.set(0,item.yaw * Math.PI / 180,0);
      transform.scale.fromArray(item.size);
      transform.updateMatrix(); mesh.setMatrixAt(i,transform.matrix);
    });
    mesh.count = items.length; mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  },[items,geometry,material,capacity]);
  return <instancedMesh ref={ref} args={[geometry,material,capacity]} dispose={null} receiveShadow
    name="Landing Stage Pier · shared modules" onClick={onSelect ? e => {
      if (e.button === 0 && e.delta < 5 && e.instanceId !== undefined) {
        e.stopPropagation(); onSelect(items[e.instanceId].id);
      }
    } : undefined}/>;
}

export function LandingStageBatch({items,lod,onSelect,fallback}: {
  items:LayoutObject[];lod:number;onSelect?:(id:string)=>void;fallback:ReactNode;
}) {
  const model = items[0].model!, asset = modelAsset(model.asset)!;
  const source = asset.lods.find(level => level.lod === lod) ?? asset.lods.at(-1)!;
  const scene=usePierScene(source);
  const draws = useMemo(() => scene ? pierDraws(scene,asset) : undefined,[scene,asset]);
  if(!draws)return fallback;
  return <group dispose={null}>{draws.filter(draw => modelVisible(draw.role,model)).map((draw,i) =>
    <DrawInstances key={i} items={items} geometry={draw.geometry} material={draw.material} onSelect={onSelect}/>
  )}</group>;
}
