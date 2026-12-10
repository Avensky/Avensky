import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D } from "three";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useNetworkStore } from "../store/session/networkStore";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { coastalFoliageOwners, isCoastalFoliageTree,
  type CoastalFoliageOwner, type CoastalFoliagePlant, type CoastalFoliageSpecies,
} from "../worldBuilder/generation/regionalCoastalFoliage";
import { createCoastalFoliageResources } from "./coastalFoliageResources";
import { weatherAt } from "./weather";

type Resources = ReturnType<typeof createCoastalFoliageResources>;

function PlantInstances({ ownerId, species, plants, resources, coarse, onSelect }: {
  ownerId: string; species: CoastalFoliageSpecies; plants: CoastalFoliagePlant[]; resources: Resources;
  coarse: boolean; onSelect?: (id: string) => void;
}) {
  const ref = useRef<InstancedMesh>(null), geometry = resources.geometries[species];
  const capacity = plants.length;
  useLayoutEffect(() => {
    const mesh = ref.current;
    return () => { mesh?.dispose(); };
  }, [capacity, geometry, resources]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const transform = new Object3D(), color = new Color();
    mesh.count = plants.length;
    for (const [i, plant] of plants.entries()) {
      transform.position.set(plant.x, plant.y, plant.z);
      transform.rotation.set(0, plant.yaw, 0);
      transform.scale.fromArray(plant.size);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, color.set(plant.color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += .12 *
      Math.max(...plants.map(plant => Math.max(plant.size[0], plant.size[2]))) + .1;
  }, [plants, capacity, geometry, resources]);
  return <instancedMesh ref={ref} args={[geometry, resources.material, capacity]}
    name={"coastal-foliage-" + species} dispose={null} receiveShadow
    castShadow={!coarse && isCoastalFoliageTree(species)} customDepthMaterial={resources.depth}
    userData={{ sourceObjectId: ownerId, species, instanceCount: capacity, allocatedInstanceCount: capacity,
      trianglesPerInstance: resources.triangles[species] }}
    onClick={onSelect ? event => {
      if (event.button === 0 && event.delta < 5) { event.stopPropagation(); onSelect(ownerId); }
    } : undefined} />;
}

function HabitatLayer({ owners, coarse, live, onSelect }: {
  owners: CoastalFoliageOwner[]; coarse: boolean; live: boolean; onSelect?: (id: string) => void;
}) {
  const resources = useMemo(() => createCoastalFoliageResources(coarse), [coarse]);
  useEffect(() => () => resources.dispose(), [resources]);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const batches = useMemo(() => owners.map(owner => {
    const species = new Map<CoastalFoliageSpecies, CoastalFoliagePlant[]>();
    for (const plant of owner.plants) {
      const plants = species.get(plant.species) ?? [];
      plants.push(plant);
      species.set(plant.species, plants);
    }
    return { owner, species: [...species.entries()] };
  }), [owners]);
  const plants = owners.flatMap(owner => owner.plants);
  const triangleCount = plants.reduce((sum, plant) => sum + resources.triangles[plant.species], 0);
  const treeCount = plants.filter(plant => isCoastalFoliageTree(plant.species)).length;
  useFrame(({ camera, clock }) => {
    if (!live || reduced?.matches || usePreferencesStore.getState().reducedMotion) {
      resources.motion.set(0, 0, 0);
      return;
    }
    const seconds = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const weather = weatherAt(seconds, camera.position.x, camera.position.z);
    const bend = Math.min(.009 * (1 + .22 * weather.rain), .12 / Math.max(.01, weather.windMps));
    resources.motion.set(weather.windX * bend, weather.windZ * bend, clock.elapsedTime);
  });
  return <group name="coastal-route-foliage" userData={{ ownerCount: owners.length,
    instanceCount: plants.length, lowPlantCount: plants.length - treeCount, treeCount,
    drawBatches: batches.reduce((sum, batch) => sum + batch.species.length, 0), triangleCount,
    geometryCount: resources.geometryCount, materialCount: 2, geometryBytes: resources.geometryBytes,
    instanceBytes: plants.length * (16 + 3) * Float32Array.BYTES_PER_ELEMENT, coarse }}>
    {batches.map(({ owner, species }) => <group key={owner.ownerId} name={"coastal-habitat-" + owner.ownerId}
      userData={{ sourceObjectId: owner.ownerId, sectorId: owner.sectorId, habitat: owner.habitat,
        geometryKey: owner.geometryKey, instanceCount: owner.plants.length,
        triangleCount: owner.plants.reduce((sum, plant) => sum + resources.triangles[plant.species], 0) }}>
      {species.map(([kind, instances]) => <PlantInstances key={kind} ownerId={owner.ownerId} species={kind}
        plants={instances} resources={resources} coarse={coarse} onSelect={onSelect} />)}
    </group>)}
  </group>;
}

/** Both the editable preview and the regional resident renderer use this path.
 * No source-document lookup or asynchronous vegetation loader can bypass the
 * verified sector payload boundary. Empty residency allocates no palette. */
export function CoastalRouteFoliage({ objects, exclude, lowDetail = false, live = false, onSelect }: {
  objects: LayoutObject[]; exclude?: string | null; lowDetail?: boolean; live?: boolean; onSelect?: (id: string) => void;
}) {
  const quality = useRenderSettingsStore(state => state.cityQuality);
  const touch = useMemo(() => window.matchMedia?.("(pointer: coarse)").matches ?? false, []);
  const coarse = lowDetail || touch || quality === "fast";
  const owners = useMemo(() => coastalFoliageOwners(objects, { lowDetail: coarse, exclude }), [objects, coarse, exclude]);
  return owners.some(owner => owner.plants.length) ?
    <HabitatLayer owners={owners} coarse={coarse} live={live} onSelect={onSelect} /> : null;
}
