import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { InstancedMesh, Object3D, Vector3, type Group } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { gust } from "../../world/landscapeWeather";
import { weatherAt } from "../../world/weather";
import { uploadInstances } from "./pineLod";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import type { LayoutObject } from "../document/layoutDocument";
import { geographicTreeDefinition } from "../generation/geographicTrees";
import { SceneryVisual } from "../props/StagingSceneryMeshes";
import type { StagingScenery } from "../props/stagingScenery";
import { ScenicProps } from "./LandscapeMeshes";
import { restTreePrimitives, treeSources, treeTiles } from "./geographicTreeLod";
import { nearestTrees, treeSeed } from "./treeDetail";
import { useEditorPreferences } from "../state/editorPreferences";

type Select = (id: string) => void;
type Stand = { near: LayoutObject[]; middle: LayoutObject[]; rest: LayoutObject[] };
const empty: number[] = [];
const broadleaf = (def: StagingScenery) => !/^stage-tree-(pine|spruce|fir)-/.test(def.id);

function pick(event: ThreeEvent<MouseEvent>, owner: LayoutObject | undefined, onSelect?: Select) {
  if (owner && onSelect && event.button === 0 && event.delta < 5) {
    event.stopPropagation();
    onSelect(owner.id);
  }
}

function withTreeSource(urls: string[], placeholder: ReactNode, draw: (url: string) => ReactNode): ReactNode {
  // A manifest omits uninstalled levels. A local installation can also be
  // partial: only request the next file after a real load or parse failure.
  return urls.reduceRight<ReactNode>((missing, url) => <AssetBoundary key={url} resetKey={url} fallback={missing}>
    <Suspense fallback={placeholder}>{draw(url)}</Suspense>
  </AssetBoundary>, placeholder);
}

function useCoarseTreeOnTouch() {
  const high = useEditorPreferences(s => s.detail === "high");
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? false, []);
  return touch && !high;
}

const treeAvailable = (url: string) => stagingAssetsEnabled && assetAvailable(url);

type Primitives = ReturnType<typeof restTreePrimitives>;
function TreeTile({ items, primitives, sway, onSelect }: { items: LayoutObject[]; primitives: Primitives; sway: boolean; onSelect?: Select }) {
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
        const flex = still ? 0 : .0055 * item.size[1] * gust(seconds, item.position[0], item.position[2]);
        m[16*i+4] = flex * wind.windX;
        m[16*i+6] = flex * wind.windZ;
      });
      uploadInstances(mesh.instanceMatrix, items.length);
    }
  });
  return <group ref={root} dispose={null}>
    {primitives.map((p, i) => <instancedMesh key={i} args={[p.geometry, p.material, capacity]}
      castShadow receiveShadow onClick={onSelect ? e => pick(e, items[e.instanceId ?? -1], onSelect) : undefined}/>)}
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

function SpeciesStand({ stand, definition, live, onSelect }: {
  stand: Stand; definition: StagingScenery; live: boolean; onSelect?: Select;
}) {
  const {close, middle, coarse} = treeSources(definition, treeAvailable);
  const touch = useCoarseTreeOnTouch();
  const [ready, setReady] = useState(false);
  const middleItems = useMemo(() => ready ? stand.middle : [...stand.middle, ...stand.near], [ready, stand]);
  const proxy = (items: LayoutObject[]) => items.length > 0 && <ScenicProps items={items} pine broadleaf={broadleaf(definition)}
    live={live} adaptive={false} detailed={false} species={definition.id} onSelect={onSelect}/>;
  const rest = (items: LayoutObject[]) => withTreeSource(coarse, proxy(items), url =>
    <RestTrees items={items} definition={definition} url={url} onSelect={onSelect}/>);
  return <>
    {!!stand.rest.length && rest(stand.rest)}
    {!!middleItems.length && withTreeSource(middle, rest(middleItems), url =>
      <RestTrees items={middleItems} definition={definition} sway={live} url={url} onSelect={onSelect}/>)}
    {!!stand.near.length && withTreeSource(touch ? coarse : close, null, url =>
      <AnimatedTrees definition={definition} items={stand.near} url={url} onSelect={onSelect} live={live} setReady={setReady}/>)}
  </>;
}

export function GeographicTrees({ items, low, live, onSelect }: {
  items: LayoutObject[]; low: boolean; live: boolean; onSelect?: Select;
}) {
  const root = useRef<Group>(null);
  const eye = useMemo(() => new Vector3(), []);
  const touch = useCoarseTreeOnTouch();
  const last = useRef({ eye: new Vector3(Infinity, 0, 0), items, low, touch });
  const [selection, setSelection] = useState({ items, near: empty, middle: empty });
  const current = !low && selection.items === items ? selection.near : empty;
  const mid = !low && selection.items === items ? selection.middle : empty;
  useFrame(({camera}) => {
    if (low || !root.current) return;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    if (last.current.items === items && last.current.low === low && last.current.touch === touch && last.current.eye.distanceToSquared(eye) < 4) return;
    last.current.eye.copy(eye); last.current.items = items; last.current.low = low; last.current.touch = touch;
    const next = nearestTrees(items, eye, current);
    const middle = nearestTrees(items, eye, mid, touch ? 95 : 175, 18, touch ? 16 : 40);
    if (current.length !== next.length || next.some((i,j) => i !== current[j]) ||
        mid.length !== middle.length || middle.some((i,j) => i !== mid[j])) setSelection({ items, near: next, middle });
  });
  const stands = useMemo(() => {
    const grouped = new Map<StagingScenery, Stand>();
    const near = new Set(current), middle = new Set(mid);
    items.forEach((item, i) => {
      const definition = geographicTreeDefinition(item)!;
      let stand = grouped.get(definition);
      if (!stand) grouped.set(definition, stand = { near: [], middle: [], rest: [] });
      (near.has(i) ? stand.near : middle.has(i) ? stand.middle : stand.rest).push(item);
    });
    return grouped;
  }, [items, current, mid]);
  return <group ref={root}>{[...stands].map(([definition, stand]) =>
    <SpeciesStand key={definition.id} definition={definition} stand={stand} live={live} onSelect={onSelect}/>)}</group>;
}

export function GeographicTreePreview({ item, definition, low }: { item: LayoutObject; definition: StagingScenery; low: boolean }) {
  const {close, coarse} = treeSources(definition, treeAvailable);
  const touch = useCoarseTreeOnTouch();
  // The editor's selection group already supplies the placement transform.
  const local = useMemo<LayoutObject[]>(() => [{ ...item, position: [0, 0, 0], size: [1, 1, 1], yaw: 0 }], [item]);
  const fallback = <ScenicProps items={[item]} pine local broadleaf={broadleaf(definition)} adaptive={false} detailed={false} species={definition.id}/>;
  return withTreeSource(low || touch ? coarse : close, fallback, url => low
    ? <RestTrees items={local} definition={definition} url={url}/>
    : <SceneryVisual definition={definition} url={url} live={false} treeShadows phase={(treeSeed(item.id) % 997) / 997}/>);
}
