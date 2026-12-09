import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, DoubleSide, IcosahedronGeometry, MeshDepthMaterial, RGBADepthPacking,
  InstancedMesh, Object3D, Vector3 } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { useFrame } from "@react-three/fiber";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { surfaceWeatherAt, tornadoSite } from "../../world/tornadoTrack";
import { leafMotion } from "./leafMotion";
import { applyTreeWind } from "./treeWind";
import { pineBatches, uploadInstances } from "./pineLod";
import { stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { NearbyTrees } from "./NearbyTrees";
import { treeModels } from "./treeDetail";
import { pineGeometry, pineSpray } from "./pineGeometry";
import { coastalPalm } from "./coastalPalm";
import { geographicTreeCanopy } from "./geographicTreeCanopy";
import { useFoliageAtlas } from "./foliageAtlas";
import { pavementFinish } from "../../world/props/pavementWeather";
import { surfaceShader } from "./streetSurface";
import type { DataTexture, MeshStandardMaterial } from "three";
import { naturalSurface, terrainGeometry, terrainShader } from "./terrainSurface";

export function TerrainSurface({ item, wireframe, concrete, asphalt, rain, photo, field, neighbours }: {
  item: LayoutObject; wireframe: boolean; concrete?: DataTexture | null; asphalt?: DataTexture | null; rain?: MeshStandardMaterial["onBeforeCompile"]; photo?: MeshStandardMaterial; field?: DataTexture | null; neighbours?: LayoutObject[];
}) {
  const soil = field && naturalSurface(item);
  const tracks = (soil === "sand" || soil === "dirt") && !!item.terrain?.trail && item.terrain.columns === 3;
  const mode = asphalt || rain ? "asphalt" : concrete ? "concrete" : tracks ? "tracks" : soil ? "soil" : "plain";
  const geometry = useMemo(() => terrainGeometry(item, mode, neighbours), [item, mode, neighbours]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const colors = geometry.hasAttribute("color");
  const asphaltFinish = useMemo(() => {
    const dry = asphalt ? surfaceShader(asphalt,"asphalt",photo) : undefined;
    return rain ? pavementFinish(rain,dry) : dry;
  }, [asphalt,photo,rain]);
  return <mesh geometry={geometry} receiveShadow castShadow>
    {asphaltFinish ? <meshStandardMaterial key={(photo?.uuid??"asphalt")+(rain?"-rain":"")} color={item.color} roughness={.9} side={DoubleSide}
      onBeforeCompile={asphaltFinish} customProgramCacheKey={()=>["district-asphalt",!!asphalt,!!photo,!!rain].join("-")}/> :
      concrete ? <meshStandardMaterial key="concrete" color={item.color} roughness={.95} side={DoubleSide}
      onBeforeCompile={surfaceShader(concrete,"concrete")} customProgramCacheKey={()=>"exchange-walk"}/> :
      field && soil ? <meshStandardMaterial key={field.uuid + soil + mode} color={item.color} roughness={.95} side={DoubleSide}
        onBeforeCompile={terrainShader(field, soil, tracks)} customProgramCacheKey={() => "land-" + mode}/> :
      <meshStandardMaterial key="plain" color={colors ? "#ffffff" : item.color} vertexColors={colors}
        roughness={.95} side={DoubleSide} wireframe={wireframe}/>}
  </mesh>;
}

function rockGeometry() {
  const mesh = new IcosahedronGeometry(.5, 1), p = mesh.attributes.position;
  const v = new Vector3();
  for (let i=0; i<p.count; i++) {
    v.fromBufferAttribute(p,i);
    v.multiplyScalar(.93+.14*Math.sin(v.x*14+v.z*7+v.y*5));
    p.setXYZ(i,v.x,Math.min(.92,v.y+.5),v.z);
  }
  mesh.computeVertexNormals();
  return mesh;
}

function StreetLeaves() {
  const atlas = useFoliageAtlas();
  return <meshStandardMaterial map={atlas} alphaTest={.36} roughness={.97} vertexColors side={DoubleSide}/>;
}

export function ScenicProps({ items, pine, onSelect, live = false, local = false, adaptive = true, broadleaf=false, detailed=true, species }: {
  items: LayoutObject[]; pine: boolean; live?: boolean; adaptive?: boolean; detailed?:boolean; species?:string; broadleaf?:boolean; onSelect?: (id:string) => void; local?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null), far = useRef<InstancedMesh>(null);
  const batches = useRef<ReturnType<typeof pineBatches> | null>(null);
  // Interactive editor instances keep their stable source indices and full mesh.
  const split = adaptive && pine && live && !local && !onSelect && items.length>=32;
  const palm = species === "coastal-feather-palm";
  const distant = useMemo(()=>split ? (palm ? coastalPalm(true) : broadleaf?geographicTreeCanopy(species ?? "street-tree","coarse"):pineGeometry(true,true)) : null,[split,palm,broadleaf,species]);
  const geometry = useMemo(() => palm ? coastalPalm(!adaptive) : broadleaf ? geographicTreeCanopy(species ?? "street-tree",adaptive ? "middle" : "coarse") : pine ? pineGeometry(live) : rockGeometry(), [pine,live,palm,broadleaf,adaptive,species]);
  const spray = useMemo(()=>pine && !broadleaf && !palm && detailed ? pineSpray() : null,[pine,broadleaf,palm,detailed]);
  useEffect(()=>()=>spray?.dispose(),[spray]);
  const modelsEnabled = !palm && stagingAssetsEnabled && live && pine && adaptive && detailed && !local && !onSelect;
  const models = useMemo(()=>modelsEnabled ? treeModels() : null,[modelsEnabled]);
  const palmClock = useRef({ value: 0 });
  const palmWind = useMemo<MeshStandardMaterial["onBeforeCompile"] | undefined>(() => palm
    ? (...args) => leafMotion(palmClock.current)(...args) : undefined, [palm]);
  const palmDepth = useMemo(() => {
    if (!palm) return;
    const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
    mat.onBeforeCompile = (...args) => leafMotion(palmClock.current)(...args);
    return mat;
  }, [palm]);
  useEffect(() => () => palmDepth?.dispose(), [palmDepth]);
  const last = useRef(-Infinity);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({camera, clock}) => {
    if (!live || !pine || !ref.current) return;
    const lod = batches.current;
    lod?.update(camera);
    models?.sync(ref.current,lod);
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    const t = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    palmClock.current.value = still ? 0 : clock.elapsedTime;
    const tick = still ? -1 : Math.floor(clock.elapsedTime*15);
    if (tick === last.current) return;
    last.current = tick;
    const map = useWorldStore.getState().map, site = tornadoSite(map);
    const primary = ref.current;
    // Local Y becomes a leaning axis in world space. Root translation,
    // picking and shadow geometry all use the same matrix.
    items.forEach(({position:[x,y,z],size:[,h]},i) => {
      const mesh = lod ? lod.meshes[lod.level[i]] : primary;
      const model = models?.ready.get(i);
      const offset = model ? 0 : (lod ? lod.slot[i] : i)*16;
      const matrix = model ? model.matrix.elements : mesh.instanceMatrix.array;
      if (model) model.matrixWorldNeedsUpdate=true;
      if (still) { matrix[offset+4]=matrix[offset+6]=0; matrix[offset+5]=h; return; }
      const wind = surfaceWeatherAt(site,t,x,z,y+1,map);
      applyTreeWind(matrix, offset, h, wind, clock.elapsedTime, x, z, palm ? 1.32 : 1);
    });
    uploadInstances(primary.instanceMatrix,primary.count);
    if (far.current) uploadInstances(far.current.instanceMatrix,far.current.count);
  });
  useEffect(() => () => geometry.dispose(),[geometry]);
  useEffect(() => () => distant?.dispose(),[distant]);
  useLayoutEffect(() => {
    const mesh = ref.current!, transform = new Object3D(), color = new Color();
    models?.reset();
    mesh.count=items.length;
    mesh.visible=true;
    items.forEach((item,i) => {
      if (!local) {
        transform.position.fromArray(item.position);
        transform.rotation.y = item.yaw*Math.PI/180;
        transform.scale.fromArray(item.size);
      }
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      // The atlas already contains bark and foliage colors.
      mesh.setColorAt(i,color.set(broadleaf ? "#ffffff" : item.color));
    });
    uploadInstances(mesh.instanceMatrix,mesh.count);
    if (mesh.instanceColor) uploadInstances(mesh.instanceColor,mesh.count);
    batches.current = far.current ? pineBatches(items,mesh,far.current) : null;
    if (!batches.current) mesh.computeBoundingSphere();
    last.current = -Infinity;
  }, [items,local,distant,geometry,models,broadleaf]);
  return <><instancedMesh ref={ref} args={[geometry,undefined,items.length]} customDepthMaterial={palmDepth} castShadow receiveShadow
    onClick={onSelect ? e => {
      if (e.button === 0 && e.delta < 5 && e.instanceId !== undefined) {
        e.stopPropagation(); onSelect(items[e.instanceId].id);
      }
    } : undefined}>
    {broadleaf ? <StreetLeaves/> : <meshStandardMaterial onBeforeCompile={palmWind} roughness={.97} map={spray} alphaTest={spray ? .52 : 0} vertexColors={pine} side={DoubleSide}/>}
  </instancedMesh>
  {distant && <instancedMesh ref={far} args={[distant,undefined,items.length]} customDepthMaterial={palmDepth} castShadow receiveShadow>
    {broadleaf ? <StreetLeaves/> : <meshStandardMaterial onBeforeCompile={palmWind} roughness={.97} vertexColors side={DoubleSide}/>}
  </instancedMesh>}
  {models && <NearbyTrees items={items} broadleaf={broadleaf} ready={models.ready}/>}</>;
}
