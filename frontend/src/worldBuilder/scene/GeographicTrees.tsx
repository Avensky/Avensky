import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { DoubleSide, InstancedMesh, MeshDepthMaterial, MeshStandardMaterial, Object3D, RGBADepthPacking, Vector3, type Group } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { foliageImage, useFoliageAtlas } from "./foliageAtlas";
import { leafMotion } from "./leafMotion";
import { applyTreeWind } from "./treeWind";
import { geographicTreeCanopy, type CanopyLevel } from "./geographicTreeCanopy";
import { weatherAt } from "../../world/weather";
import { uploadInstances } from "./pineLod";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import type { LayoutObject } from "../document/layoutDocument";
import { geographicTreeDefinition } from "../generation/geographicTrees";
import { useCityTree } from "../models/installedTreeArt";
import { installedTreeSources, type CityTreeFile, type TreeLevel } from "../models/cityTreeFiles";
import { useInstalledTreeHashes } from "../models/triCityArt";
import { SceneryVisual, SceneryVisualFromScene } from "../props/StagingSceneryMeshes";
import type { StagingScenery } from "../props/stagingScenery";
import { ScenicProps } from "./LandscapeMeshes";
import { restTreePrimitives, treeSources, treeTiles } from "./geographicTreeLod";
import { nearestTrees, treeSeed } from "./treeDetail";
import { useEditorPreferences } from "../state/editorPreferences";

type Select = (id: string) => void;
type Stand = { near: LayoutObject[]; middle: LayoutObject[]; rest: LayoutObject[] };
const empty: number[] = [];
const broadleaf = (def: StagingScenery) => !/^stage-tree-(pine|spruce|fir|juniper)-/.test(def.id);

function pick(event: ThreeEvent<MouseEvent>, owner: LayoutObject | undefined, onSelect?: Select) {
  if (owner && onSelect && event.button === 0 && event.delta < 5) {
    event.stopPropagation();
    onSelect(owner.id);
  }
}

function withTreeSource(urls: string[], placeholder: ReactNode, draw: (url: string) => ReactNode, unavailable = placeholder): ReactNode {
  // A manifest omits uninstalled levels. A local installation can also be
  // partial: only request the next file after a real load or parse failure.
  return urls.reduceRight<ReactNode>((missing, url) => <AssetBoundary key={url} resetKey={url} fallback={missing}>
    <Suspense fallback={placeholder}>{draw(url)}</Suspense>
  </AssetBoundary>, unavailable);
}

function useCoarseTreeOnTouch() {
  const high = useEditorPreferences(s => s.detail === "high");
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? false, []);
  return touch && !high;
}

const treeAvailable = (url: string) => stagingAssetsEnabled && assetAvailable(url);

type Primitives = ReturnType<typeof restTreePrimitives>;
function TreeTile({ items, primitives, sway, depth, onSelect }: { items: LayoutObject[]; primitives: Primitives; sway: boolean; depth?: MeshDepthMaterial; onSelect?: Select }) {
  const root = useRef<Group>(null);
  const capacity = 2 ** Math.ceil(Math.log2(items.length));
  useLayoutEffect(() => {
    const meshes = root.current!.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh);
    // Own the instance buffers. The source GLB owns its shared materials and
    // textures, and RestTrees owns the shared static geometry.
    return () => meshes.forEach(mesh => mesh.dispose());
  }, [capacity, primitives]);
  useLayoutEffect(() => {
    const transform = new Object3D();
    const meshes = root.current!.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh);
    for (const [i, item] of items.entries()) {
      transform.position.fromArray(item.position);
      transform.rotation.y = item.yaw * Math.PI / 180;
      transform.scale.fromArray(item.size);
      transform.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(i, transform.matrix);
    }
    for (const mesh of meshes) {
      mesh.count = items.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [items, primitives]);
  const lastWind = useRef(-Infinity);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => {
    if (!sway || !root.current) return;
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    const tick = still ? -1 : Math.floor(clock.elapsedTime * 12);
    if (tick === lastWind.current) return;
    lastWind.current = tick;
    const seconds = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const [x, , z] = items[0].position;
    const wind = weatherAt(seconds, x, z);
    for (const mesh of root.current.children) {
      if (!(mesh instanceof InstancedMesh)) continue;
      const m = mesh.instanceMatrix.array;
      items.forEach((item, i) => {
        if (still) {
          m[16*i+4] = m[16*i+6] = 0;
          m[16*i+5] = item.size[1];
        } else applyTreeWind(m, i*16, item.size[1], wind, clock.elapsedTime, item.position[0], item.position[2]);
      });
      uploadInstances(mesh.instanceMatrix, items.length);
    }
  });
  return <group ref={root} dispose={null}>
    {primitives.map((p, i) => <instancedMesh key={i} args={[p.geometry, p.material, capacity]}
      customDepthMaterial={depth} castShadow receiveShadow onClick={onSelect ? e => pick(e, items[e.instanceId ?? -1], onSelect) : undefined}/>)}
  </group>;
}

// One shared atlas serves every fallback branch, including public/offline builds.
function PortableStand({ items, definition, level, live, onSelect }: {
  items: LayoutObject[]; definition: StagingScenery; level: CanopyLevel; live: boolean; onSelect?: Select;
}) {
  const texture = useFoliageAtlas();
  const time = useRef({ value: 0 });
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => { time.current.value = live && !reduced?.matches && !usePreferencesStore.getState().reducedMotion ? clock.elapsedTime : 0; });
  const geometry = useMemo(() => geographicTreeCanopy(definition.id, level), [definition, level]);
  const material = useMemo(() => {
    const mat = new MeshStandardMaterial({ map: texture, alphaTest: .30, alphaToCoverage: true,
      side: DoubleSide, roughness: .87, vertexColors: true });
    mat.customProgramCacheKey = () => "city-leaf-sprays-v1";
    mat.onBeforeCompile = (...args) => leafMotion(time.current)(...args);
    return mat;
  }, [texture]);
  const depth = useMemo(() => {
    const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: texture, alphaTest: .3, side: DoubleSide });
    mat.onBeforeCompile = (...args) => leafMotion(time.current)(...args);
    mat.customProgramCacheKey = () => "city-leaf-depth-v1";
    return mat;
  }, [texture]);
  useEffect(() => () => depth.dispose(), [depth]);
  const primitives = useMemo(() => [{ geometry, material }], [geometry, material]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <group name={"Scanned foliage · " + definition.id + " · " + level}>
    <TreeTile items={items} primitives={primitives} depth={depth} sway={live && level !== "coarse"} onSelect={onSelect}/>
  </group>;
}

function RestTrees({ items, definition, url, sway=false, onSelect }: {
  items: LayoutObject[]; definition: StagingScenery; url: string; sway?: boolean; onSelect?: Select;
}) {
  const {scene} = useAssetGLTF(url, false);
  const primitives = useMemo(() => restTreePrimitives(scene, definition), [scene, definition]);
  useEffect(() => () => primitives.forEach(p => p.geometry.dispose()), [primitives]);
  const tiles = useMemo(() => treeTiles(items), [items]);
  return <group name={'Authored tree stand · ' + definition.label} dispose={null}>
    {[...tiles].map(([key, owners]) => <TreeTile key={key} items={owners} primitives={primitives} sway={sway} onSelect={onSelect}/>)}
  </group>;
}

function AnimatedTrees({ items, definition, url, onSelect, live, setReady }: {
  items: LayoutObject[]; definition: StagingScenery; url: string; onSelect?: Select; live: boolean;
  setReady: (ready: boolean) => void;
}) {
  // A single boundary per species resolves when every new rig has mounted.
  // Keep its static instances visible while the close model is in flight.
  useLayoutEffect(() => {
    setReady(true);
    return () => setReady(false);
  }, [setReady, url]);
  return <>{items.map(item => <group key={item.id} name={'Animated tree · ' + item.id} position={item.position}
    rotation={[0, item.yaw * Math.PI / 180, 0]} scale={item.size}
    onClick={onSelect ? e => pick(e, item, onSelect) : undefined}>
    <SceneryVisual definition={definition} url={url} live={live} treeShadows phase={(treeSeed(item.id) % 997) / 997}/>
  </group>)}</>;
}

type PrivateStandProps = {
  items: LayoutObject[]; definition: StagingScenery; level: TreeLevel; live: boolean; onSelect?: Select;
  setReady?: (ready: boolean) => void;
};
function ReadyTree({ setReady, children }: { setReady?: (ready: boolean) => void; children: ReactNode }) {
  useLayoutEffect(() => {
    setReady?.(true);
    return () => setReady?.(false);
  }, [setReady]);
  return children;
}
function InstalledStand({ file, card, fail, pending, items, definition, level, live, onSelect, setReady }: PrivateStandProps & {
  file: CityTreeFile; card: boolean; fail: ReactNode; pending: ReactNode;
}) {
  const result = useCityTree(file, card);
  const tree = result?.tree;
  const fitted = useMemo(() => tree ? { ...definition, ...tree.frame } : definition, [tree, definition]);
  const tiles = useMemo(() => treeTiles(items), [items]);
  if (!result) return pending;
  if (!tree) return fail;
  const rig = tree.animated;
  return <ReadyTree setReady={setReady}><group name={'Installed tree · ' + file.name + ' · ' + (card ? "card" : level)} dispose={null}>
    {rig ? items.map(item => <group key={item.id} position={item.position} rotation={[0, item.yaw * Math.PI / 180, 0]} scale={item.size}
      onClick={onSelect ? event => pick(event, item, onSelect) : undefined}>
      <SceneryVisualFromScene gltf={rig} definition={fitted} live={live} treeShadows phase={(treeSeed(item.id) % 997) / 997}/>
    </group>) : [...tiles].map(([key, owners]) =>
      <TreeTile key={key} items={owners} primitives={tree.primitives} sway={live && (level !== "coarse" || !!setReady)} onSelect={onSelect}/>)}
  </group></ReadyTree>;
}
function privateStand(props: PrivateStandProps, hashes: ReadonlySet<string>, fallback: ReactNode) {
  const sources = installedTreeSources(props.definition.id, props.level, hashes);
  return sources.reduceRight<ReactNode>((fail, { file, card }) =>
    <AssetBoundary key={file.hash} resetKey={file.hash} fallback={fail}>
      <InstalledStand {...props} file={file} card={card} fail={fail} pending={fallback}/>
    </AssetBoundary>, fallback);
}

function SpeciesStand({ stand, definition, live, low, onSelect, restPose = false }: {
  stand: Stand; definition: StagingScenery; live: boolean; low: boolean; onSelect?: Select; restPose?: boolean;
}) {
  const {close, middle, coarse} = treeSources(definition, treeAvailable);
  const touch = useCoarseTreeOnTouch();
  const [ready, setReady] = useState(false);
  const middleItems = useMemo(() => ready ? stand.middle : [...stand.middle, ...stand.near], [ready, stand]);
  const installed = useInstalledTreeHashes();
  const proxy = (items: LayoutObject[], level: CanopyLevel = "coarse") => {
    if (!items.length) return null;
    const placeholder = <ScenicProps items={items} pine broadleaf={broadleaf(definition)}
      live={live} adaptive={level === "close"} detailed={level === "close"} species={definition.id} onSelect={onSelect}/>;
    return <AssetBoundary resetKey={foliageImage} fallback={placeholder}><Suspense fallback={placeholder}>
      <PortableStand items={items} definition={definition} level={level} live={live} onSelect={onSelect}/>
    </Suspense></AssetBoundary>;
  };
  const middleProxy = <>{proxy(stand.middle, "middle")}{!ready && proxy(stand.near, touch ? "middle" : "close")}</>;
  const rest = (items: LayoutObject[], fallback: ReactNode = proxy(items)) => withTreeSource(coarse, fallback, url =>
    <RestTrees items={items} definition={definition} url={url} onSelect={onSelect}/>,
    privateStand({ items, definition, level: "coarse", live, onSelect }, installed, fallback));
  const middleRest = rest(middleItems, middleProxy);
  const middleFallback = privateStand({ items: middleItems, definition, level: low ? "coarse" : "middle", live, onSelect }, installed, middleRest);
  // An available reduced file still depicts the actual planted species.
  const stagedMiddle = low ? coarse : [...middle, ...coarse];
  const closeFallback = privateStand({ items: stand.near, definition, level: touch ? "coarse" : "close", live, onSelect, setReady }, installed, null);
  return <>
    {!!stand.rest.length && <group name="Distant trees">{rest(stand.rest)}</group>}
    {!!middleItems.length && <group name="Mid-distance trees">{withTreeSource(stagedMiddle, middleRest, url =>
      <RestTrees items={middleItems} definition={definition} sway={live} url={url} onSelect={onSelect}/>, middleFallback)}</group>}
    {!!stand.near.length && <group name="Close trees">{withTreeSource(touch ? coarse : close, null, url =>
      restPose ? <ReadyTree setReady={setReady}><RestTrees items={stand.near} definition={definition} url={url} sway={live} onSelect={onSelect}/></ReadyTree> :
        <AnimatedTrees definition={definition} items={stand.near} url={url} onSelect={onSelect} live={live} setReady={setReady}/>, closeFallback)}</group>}
  </>;
}

export function GeographicTrees({ items, low, live, onSelect, definitionFor = geographicTreeDefinition, restPose = false }: {
  items: LayoutObject[]; low: boolean; live: boolean; onSelect?: Select;
  definitionFor?: (item: LayoutObject) => StagingScenery | undefined;
  restPose?: boolean;
}) {
  const root = useRef<Group>(null);
  const eye = useMemo(() => new Vector3(), []);
  const touch = useCoarseTreeOnTouch();
  const last = useRef({ eye: new Vector3(Infinity, 0, 0), items, low, touch });
  const [selection, setSelection] = useState({ items, near: empty, middle: empty });
  const current = !low && selection.items === items ? selection.near : empty;
  const mid = selection.items === items ? selection.middle : empty;
  useFrame(({camera}) => {
    if (!root.current) return;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    if (last.current.items === items && last.current.low === low && last.current.touch === touch && last.current.eye.distanceToSquared(eye) < 4) return;
    last.current.eye.copy(eye); last.current.items = items; last.current.low = low; last.current.touch = touch;
    const next = low ? empty : nearestTrees(items, eye, current);
    const middle = nearestTrees(items, eye, mid, low ? 60 : touch ? 95 : 175, 18, low ? 8 : touch ? 16 : 40);
    if (current.length !== next.length || next.some((i,j) => i !== current[j]) ||
        mid.length !== middle.length || middle.some((i,j) => i !== mid[j])) setSelection({ items, near: next, middle });
  });
  const stands = useMemo(() => {
    const grouped = new Map<StagingScenery, Stand>();
    const near = new Set(current), middle = new Set(mid);
    items.forEach((item, i) => {
      const definition = definitionFor(item);
      if (!definition) return;
      let stand = grouped.get(definition);
      if (!stand) grouped.set(definition, stand = { near: [], middle: [], rest: [] });
      (near.has(i) ? stand.near : middle.has(i) ? stand.middle : stand.rest).push(item);
    });
    return grouped;
  }, [items, current, mid, definitionFor]);
  return <group ref={root}>{[...stands].map(([definition, stand]) =>
    <SpeciesStand key={definition.id} definition={definition} stand={stand} live={live} low={low} restPose={restPose} onSelect={onSelect}/>)}</group>;
}

export function GeographicTreePreview({ item, definition, low }: { item: LayoutObject; definition: StagingScenery; low: boolean }) {
  const {close, coarse} = treeSources(definition, treeAvailable);
  const touch = useCoarseTreeOnTouch();
  // The editor's selection group already supplies the placement transform.
  const local = useMemo<LayoutObject[]>(() => [{ ...item, position: [0, 0, 0], size: [1, 1, 1], yaw: 0 }], [item]);
  const placeholder = <ScenicProps items={[item]} pine local broadleaf={broadleaf(definition)} species={definition.id}
    adaptive={!low && !touch} detailed={!low && !touch && !stagingAssetsEnabled}/>;
  const fallback = <AssetBoundary resetKey={foliageImage} fallback={placeholder}><Suspense fallback={placeholder}>
    <PortableStand items={local} definition={definition} level={low || touch ? "middle" : "close"} live={false}/>
  </Suspense></AssetBoundary>;
  const installed = useInstalledTreeHashes();
  return withTreeSource(low || touch ? coarse : close, fallback, url => low
    ? <RestTrees items={local} definition={definition} url={url}/>
    : <SceneryVisual definition={definition} url={url} live={false} treeShadows phase={(treeSeed(item.id) % 997) / 997}/>,
    privateStand({ items: local, definition, live: false, level: low || touch ? "coarse" : "close" }, installed, fallback));
}
