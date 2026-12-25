import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, InstancedMesh, Object3D } from "three";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { southBayGreenOwners, southBayGreenSource, southBayTreeForItem, type SouthBayGreenOwner, type SouthBayShrub } from "../worldBuilder/generation/southBayGreen";
import { GeographicTrees } from "../worldBuilder/scene/GeographicTrees";
import { useFoliageAtlas } from "../worldBuilder/scene/foliageAtlas";
import { createSouthBayUnderstorey } from "./southBayUnderstorey";

type Resources = ReturnType<typeof createSouthBayUnderstorey>;
function ShrubInstances({ ownerId, plants, resources, onSelect }: {
  ownerId: string; plants: SouthBayShrub[]; resources: Resources; onSelect?: (id: string) => void;
}) {
  const ref = useRef<InstancedMesh>(null), geometry = resources.geometries[plants[0].species], count = plants.length;
  useLayoutEffect(() => { const mesh = ref.current; return () => { mesh?.dispose(); }; }, [count, geometry, resources]);
  useLayoutEffect(() => {
    const mesh = ref.current!; const transform = new Object3D(), tint = new Color();
    mesh.count = count;
    plants.forEach((plant, i) => {
      transform.position.fromArray(plant.position); transform.scale.fromArray(plant.size); transform.rotation.set(0, plant.yaw, 0);
      transform.updateMatrix(); mesh.setMatrixAt(i, transform.matrix); mesh.setColorAt(i, tint.set(plant.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += .15;
  }, [plants, count, resources]);
  return <instancedMesh ref={ref} args={[geometry, resources.material, count]} customDepthMaterial={resources.depth}
    receiveShadow castShadow dispose={null} name={"South Bay understorey · " + plants[0].species}
    userData={{ sourceObjectId: ownerId, instanceCount: count, trianglesPerInstance: resources.triangles[plants[0].species] }}
    onClick={onSelect ? event => { if (event.button === 0 && event.delta < 5) { event.stopPropagation(); onSelect(ownerId); } } : undefined}/>;
}

export function Understorey({ owners, low, live, onSelect }: {
  owners: SouthBayGreenOwner[]; low: boolean; live: boolean; onSelect?: (id: string) => void;
}) {
  const texture = useFoliageAtlas(), resources = useMemo(() => createSouthBayUnderstorey(texture, low), [texture, low]);
  useEffect(() => () => resources.dispose(), [resources]);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ clock }) => {
    resources.updateTime(live && !reduced?.matches && !usePreferencesStore.getState().reducedMotion ? clock.elapsedTime : 0);
  });
  const batches = useMemo(() => owners.flatMap(owner => {
    const groups = new Map<string, SouthBayShrub[]>();
    owner.shrubs.forEach(plant => {
      const key = plant.species + ":" + Math.floor(plant.position[0] / 96) + ":" + Math.floor(plant.position[2] / 96);
      const list = groups.get(key) ?? []; list.push(plant); groups.set(key, list);
    });
    return [...groups].map(([key, plants]) => ({ key: owner.ownerId + ":" + key, ownerId: owner.ownerId, plants }));
  }), [owners]);
  return <group name="south-bay-understorey" userData={{ instanceCount: owners.reduce((n, owner) => n + owner.shrubs.length, 0),
    drawBatches: batches.length, source: "Native chamise and laurel-sumac photographed foliage; reviewed root envelopes" }}>
    {batches.map(({ key, ...batch }) => <ShrubInstances key={key} {...batch} resources={resources} onSelect={onSelect}/>)}
  </group>;
}

/** A visual layer owned by the actual resident native land/bank records. The
 * authored layout, collision budget, map identity and asset catalog are retained. */
export function SouthBayGreenCorridors({ objects, exclude, lowDetail = false, live = false, onSelect }: {
  objects: LayoutObject[]; exclude?: string | null; lowDetail?: boolean; live?: boolean; onSelect?: (id: string) => void;
}) {
  const quality = useRenderSettingsStore(state => state.cityQuality);
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? false, []);
  const low = lowDetail || touch || quality === "fast";
  const owners = useMemo(() => southBayGreenOwners(objects, { lowDetail: low, exclude }), [objects, exclude, low]);
  const trees = useMemo(() => owners.flatMap(owner => owner.trees), [owners]);
  const treeOwners = useMemo(() => new Map(owners.flatMap(owner => owner.trees.map(tree => [tree.id, owner.ownerId] as const))), [owners]);
  const canopyRuns = useMemo(() => {
    const retained=new Set(owners.flatMap(owner=>owner.sourceTreeIndices));
    return (southBayGreenSource.canopyRuns??[]).map(run=>({id:run.id,trees:run.treeIndices.filter(index=>retained.has(index)).length}));
  },[owners]);
  if (!owners.length) return null;
  return <group name="south-bay-green-corridors" userData={{ ownerCount: owners.length, treeCount: trees.length,
    shrubCount: owners.reduce((n, owner) => n + owner.shrubs.length, 0),
    sourceOwners: owners.map(owner => ({ id: owner.ownerId, geometryKey: owner.geometryKey })), canopyRuns, low }}>
    {!!trees.length && <GeographicTrees items={trees} low={low} live={live} definitionFor={southBayTreeForItem} restPose
      onSelect={onSelect ? id => { const owner = treeOwners.get(id); if (owner) onSelect(owner); } : undefined}/>}
    <AssetBoundary resetKey="south-bay-native-foliage" fallback={null}><Suspense fallback={null}>
      <Understorey owners={owners} low={low} live={live} onSelect={onSelect}/>
    </Suspense></AssetBoundary>
  </group>;
}
