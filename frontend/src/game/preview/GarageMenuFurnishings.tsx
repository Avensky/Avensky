import { GarageTurbineDeck } from "./GarageTurbineDeck";
import { GarageFleetHologram } from "./GarageFleetHologram";
import { GarageCatalogObject, GarageShopObjects } from "./GarageShopObjects";
import { GaragePropSelection } from "../../worldBuilder/garage/GaragePropSelection";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { Suspense, useMemo, useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Group, Mesh, MeshStandardMaterial } from "three";
import { CRANE_SCALE, GARAGE_PROP_IDS, floorPlacement } from "./garageServiceLayout";
import { garageFixture } from "./garageFixtureModels";
import { usePersonalGarage, useGarageAccountLayout } from "../../store/social/personalGarage";
import { buildFurnishings } from "./garageFurnishings";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";

type Triple = [number, number, number];

type WorkshopProp = "metal-tool-chest" | "metal-shelf";

type EvaluationProp = "engine-crane" | "car-jack" | "cabinet";
type PropPlacement = { position?: Triple; yaw?: number; scale?: number; onReady?: (mounted: boolean) => void };

function WorkshopModel({ url, onReady }: { url: string; onReady?: PropPlacement["onReady"] }) {
  const { scene } = useAssetGLTF(url);
  const host = useRef<Group>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    // These metals need the same workshop bounce as the painted fixtures. Tint their
    // original base map so surface wear remains visible in the unlit recesses.
    const object = scene.clone();
    const materials: MeshStandardMaterial[] = [];
    object.traverse(child => {
      if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return;
      const finish = child.material.clone();
      finish.emissiveMap = finish.map;
      finish.emissive.setRGB(.46, .39, .31);
      child.material = finish;
      materials.push(finish);
    });
    host.current?.add(object);
    onReady?.(true);
    invalidate();
    return () => {
      object.removeFromParent();
      onReady?.(false);
      for (const material of materials) material.dispose();
    };
  }, [scene, invalidate, onReady]);
  return <group ref={host} />;
}

function WorkshopPropModel({ name, url, position, yaw = 0, scale = 1, onReady }:
  PropPlacement & { name: WorkshopProp | EvaluationProp; url: string }) {
  return <group name={name} position={position} rotation-y={yaw} scale={scale}>
    <AssetBoundary resetKey={url} fallback={null}>
      <Suspense fallback={null}><WorkshopModel url={url} onReady={onReady} /></Suspense>
    </AssetBoundary>
  </group>;
}

function OpenWorkshopProp({ name, ...placement }: PropPlacement & { name: WorkshopProp }) {
  return <WorkshopPropModel name={name} url={`/open-art/garage/${name}/${name}.gltf`} {...placement} />;
}

function EvaluationWorkshopProp({ name, ...placement }: PropPlacement & { name: EvaluationProp }) {
  const url = `/models/world/garage-evaluation/${name}.glb`;
  if (!stagingAssetsEnabled || !assetAvailable(url)) return null;
  return <WorkshopPropModel name={name} url={url} {...placement} />;
}

const replaced = new Set(GARAGE_PROP_IDS.filter(garageFixture));

// Stable sibling of preview contents in the existing LiveGarage canvas.
export function GarageRoom({ mode }: { mode: "parked" | "workshop" | "visit" }) {
  return <>
    <GarageMenuFurnishings />
    {mode !== "visit" && <>
      <GarageFleetHologram />
      <GarageTurbineDeck parked={mode === "parked"} workshop={mode === "workshop"} />
    </>}
  </>;
}

export function GarageMenuFurnishings() {
  const editing = useGarageEditor(s => s.page === "room");
  useGarageAccountLayout();
  const layout = usePersonalGarage(state => state.layout);
  const scene = useThree(state => state.scene);
  const invalidate = useThree(state => state.invalidate);
  const current = useRef<ReturnType<typeof buildFurnishings> | null>(null);
  const mountedModels = useRef(new Set<EvaluationProp>());
  const onReady = useMemo(() => {
    const track = (name: EvaluationProp) => (mounted: boolean) => {
      if (mounted) mountedModels.current.add(name);
      else mountedModels.current.delete(name);
      current.current?.showFallback(name, !mounted);
      invalidate();
    };
    return { cabinet: track("cabinet"), jack: track("car-jack"), crane: track("engine-crane") };
  }, [invalidate]);
  useLayoutEffect(() => {
    const furnishings = buildFurnishings(undefined, replaced);
    current.current = furnishings;
    furnishings.apply(usePersonalGarage.getState().layout);
    for (const name of mountedModels.current) furnishings.showFallback(name, false);
    scene.add(furnishings.group);
    invalidate();
    return () => {
      current.current = null;
      scene.remove(furnishings.group);
      furnishings.dispose();
      invalidate();
    };
  }, [scene, invalidate]);
  useLayoutEffect(() => {
    current.current?.apply(layout);
    invalidate();
  }, [invalidate, layout]);
  const { lockers, toolbox, jack, crane, shelf } = layout;
  return <>
    {editing && <GaragePropSelection layout={layout}/>}
    <GarageShopObjects extras={layout.extras}/>
    {GARAGE_PROP_IDS.map(id => {
      const fixture = garageFixture(id);
      if (!fixture) return null;
      const { position, yaw } = floorPlacement(layout[id]);
      return <group key={id} name={`garage-fixture-${id}`} position={position} rotation-y={yaw}>
        <group position={[fixture.x, 0, fixture.z]}><GarageCatalogObject model={fixture.model}/></group>
      </group>;
    })}
    {!replaced.has("toolbox") && <group position={[toolbox.x, 0, toolbox.z]} rotation-y={toolbox.yaw}>
      <OpenWorkshopProp name="metal-tool-chest" position={[0, .255, -.06]} scale={1.12} />
    </group>}
    {!replaced.has("jack") && <EvaluationWorkshopProp name="car-jack" {...floorPlacement(jack)} onReady={onReady.jack} />}
    {!replaced.has("crane") && <EvaluationWorkshopProp name="engine-crane" {...floorPlacement(crane)} scale={CRANE_SCALE} onReady={onReady.crane} />}
    {!replaced.has("lockers") && <group position={[lockers.x, 0, lockers.z]} rotation-y={lockers.yaw}>
      <EvaluationWorkshopProp name="cabinet" position={[.32, 0, -.16]} onReady={onReady.cabinet} />
    </group>}
    {!replaced.has("shelf") && <OpenWorkshopProp name="metal-shelf" {...floorPlacement(shelf)} />}
  </>;
}
