import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { AnimationMixer, Matrix3, Matrix4, Mesh, Vector3, type Group, type Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { applyTreeWind } from "../scene/treeWind";
import { weatherAt } from "../../world/weather";
import { TIMES_SQUARE_PIECE } from "./timesSquareSource";
import { isCityScenery, isMooredMarinaBoat, marinaDetailTier, nearScenery, treeWindPlayback } from "./sceneryDetail";
import { MotorYachtProxy, SceneryProxy } from "./SceneryProxy";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import type { LayoutObject } from "../document/layoutDocument";
import { stagingSceneryFor, type StagingScenery } from "./stagingScenery";

// These fabric nodes are separate from the mast, stays and boom in all three
// fitted detail levels. Only hide them on a clone placed at a mooring.
const sailCloth: Readonly<Record<string, string | undefined>> = {
  "stage-marina-blue-sail-dinghy": "arch48_013_obj_04",
  "stage-marina-cruising-catamaran": "270-230087",
};
type VisualProps = { definition: StagingScenery; live: boolean; phase?: number; treeShadows?: boolean; moored?: boolean };
type ParsedScenery = Pick<ReturnType<typeof useAssetGLTF>, "scene" | "animations"> &
  Partial<Pick<ReturnType<typeof useAssetGLTF>, "parser">>;
export function SceneryVisual({ url, ...visual }: VisualProps & { url: string }) {
  const gltf = useAssetGLTF(url, "/draco/");
  return <SceneryVisualFromScene {...visual} gltf={gltf}/>;
}
export function SceneryVisualFromScene({ definition, gltf, live, phase=0, treeShadows=false, moored=false }: VisualProps & { gltf: ParsedScenery }) {
  const crown = useRef<Group>(null);
  const view = useMemo(() => {
    if (definition.id === "stage-harbor-rib") return prepareHarborRib(gltf.scene);
    if (definition.node === undefined) {
      const view = definition.kind === "tree" ? clone(gltf.scene) : gltf.scene.clone(true);
      const cloth = moored && sailCloth[definition.id];
      if (cloth) {
        const sail = view.getObjectByName(cloth);
        if (sail) sail.visible = false;
      }
      if (treeShadows) view.traverse(node => {
        if (node instanceof Mesh) { node.castShadow = true; node.receiveShadow = true; }
      });
      return view;
    }
    let source: Object3D | undefined;
    gltf.scene.traverse(node => {
      if (gltf.parser?.associations.get(node)?.nodes === definition.node) source = node;
    });
    if (!source) throw new Error("Missing street-prop group " + definition.node);
    source.updateWorldMatrix(true, false);
    const instance = source.clone(true);
    instance.matrix.copy(source.matrixWorld);
    instance.matrixAutoUpdate = false;
    return instance;
  }, [definition, gltf, moored, treeShadows]);
  const mixer = useMemo(() => gltf.animations[0] ? new AnimationMixer(view) : null, [gltf, view]);
  const reduced = useMemo(()=>window.matchMedia?.("(prefers-reduced-motion: reduce)"),[]);
  const modelPosition = useMemo(() => new Vector3(), []);
  const wind = useRef({ next: -Infinity, speed: 1, sample: { rain: 0, windMps: 0, windX: 0, windZ: 0 } });
  const inverse = useMemo(() => new Matrix3(), []);
  const axis = useMemo(() => new Vector3(), []);
  const pose = useMemo(() => new Matrix4(), []);
  const scale = useMemo(() => new Vector3(1, 1, 1).divide(new Vector3().fromArray(definition.rawSize)), [definition]);
  const offset = useMemo(() => new Vector3().fromArray(definition.origin).negate().multiply(scale), [definition, scale]);
  useEffect(() => {
    if (mixer) {
      const clip=gltf.animations[0];
      mixer.clipAction(clip).play().time=phase*clip.duration;
    }
    return () => {
      mixer?.stopAllAction();
      mixer?.uncacheRoot(view);
      if (definition.kind!=="tree" && !mixer) return;
      view.traverse(obj => {
        if ("isSkinnedMesh" in obj && obj.isSkinnedMesh && "skeleton" in obj) {
          (obj.skeleton as { dispose(): void }).dispose();
        }
      });
    };
  }, [gltf.animations, mixer, view, phase, definition.kind]);
  useFrame(({ camera, clock }, delta) => {
    const anchor = crown.current, owner = anchor?.parent;
    if (!anchor || !owner || (!mixer && !treeShadows)) return;
    if (definition.kind === "tree" && (reduced?.matches || usePreferencesStore.getState().reducedMotion)) {
      anchor.matrix.identity(); anchor.matrixWorldNeedsUpdate = true;
      return;
    }
    owner.getWorldPosition(modelPosition);
    if (live && modelPosition.distanceToSquared(camera.position) > 90 ** 2) return;
    if (live && definition.kind === "tree") {
      const state = wind.current;
      if (clock.elapsedTime >= state.next) {
        const seconds = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
        state.sample = weatherAt(seconds, modelPosition.x, modelPosition.z);
        state.speed = treeWindPlayback(state.sample.windMps);
        state.next = clock.elapsedTime + .25;
      }
      if (treeShadows) {
        // Apply downwind shear above the normalized root. Transform a world
        // displacement through the authored yaw and nonuniform planting scale.
        const height = axis.setFromMatrixColumn(owner.matrixWorld, 1).length();
        applyTreeWind(pose.elements, 0, height, state.sample, clock.elapsedTime, modelPosition.x, modelPosition.z);
        inverse.setFromMatrix4(owner.matrixWorld).invert();
        axis.set(pose.elements[4], pose.elements[5]-height, pose.elements[6]).applyMatrix3(inverse);
        anchor.matrix.elements[4] = axis.x; anchor.matrix.elements[5] = 1+axis.y; anchor.matrix.elements[6] = axis.z;
        anchor.matrixWorldNeedsUpdate = true;
      }
    }
    mixer?.update(Math.min(delta, .06) * (live ? wind.current.speed : 1));
  });
  return <group ref={crown} matrixAutoUpdate={false}><group position={offset} scale={scale} dispose={null}><primitive object={view}/></group></group>;
}

const hullMin = new Vector3(-.5, 0, -.5);
const hullMax = new Vector3(.5, 1, .5);

export function StagingSceneryMesh({ piece, live = false, low = false, moored = false, fallback: suppliedFallback }: { piece: string; live?: boolean; low?: boolean; moored?: boolean; fallback: ReactNode }) {
  const placement = useRef<Group>(null);
  const fallback = piece === "stage-yacht" ? <MotorYachtProxy/> : suppliedFallback;
  const definition = stagingSceneryFor(piece);
  const [level, setLevel] = useState<number | null>(null);
  const point = useMemo(() => new Vector3(), []);
  const available = definition?.urls.filter(assetAvailable);
  const lastTier = (available?.length ?? 1)-1;
  const useBoatTiers = piece.startsWith("stage-marina-") && (live || moored);
  const nearest = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (!placement.current) return;
    if (useBoatTiers) {
      // A camera alongside the bow of a 60 m yacht is close to the model.
      // Measure from its scaled hull bounds and decide before requesting a GLB.
      camera.getWorldPosition(point);
      placement.current.worldToLocal(nearest.copy(point)).clamp(hullMin, hullMax);
      const distance = placement.current.localToWorld(nearest).distanceTo(point);
      const tier = marinaDetailTier(distance, level ?? -1, low);
      if (level !== tier) setLevel(tier);
      return;
    }
    if (!live || lastTier < 1) return;
    const distance = placement.current.getWorldPosition(point).distanceTo(camera.position);
    const tier = level ?? 0;
    const change = distance > (tier === 0 ? 85 : 155) && tier < lastTier ? tier + 1
      : distance < (tier === 1 ? 68 : 130) && tier > 0 ? tier - 1 : tier;
    if (tier !== change) setLevel(change);
  });
  if (!definition || !available?.length || !stagingAssetsEnabled) return fallback;
  if (useBoatTiers && level === null) return <group ref={placement}>{fallback}</group>;
  const url = available[Math.min(lastTier, live || useBoatTiers ? level ?? 0 : 0)];
  return <group ref={placement}><AssetBoundary resetKey={url} fallback={fallback}>
    <Suspense fallback={fallback}><SceneryVisual definition={definition} url={url} live={live} moored={moored}/></Suspense>
  </AssetBoundary></group>;
}

function StagingSceneryPlacement({ item, live, low, onSelect, detailed, fallback }: {
  item: LayoutObject; live: boolean; low: boolean; onSelect?: (id: string) => void; detailed: boolean; fallback: ReactNode;
}) {
  return <group position={item.position} rotation={[0, item.yaw*Math.PI/180, 0]} scale={item.size}
    onClick={onSelect ? event => {
      if (event.button === 0 && event.delta < 5) { event.stopPropagation(); onSelect(item.id); }
    } : undefined}>
    {detailed ? <StagingSceneryMesh piece={item.piece} live={live} low={low} moored={isMooredMarinaBoat(item)} fallback={fallback}/>
      : fallback}
  </group>;
}

export function StagingSceneryPlacements({ items, live, low, limitCityScenery, onSelect, renderFallback }: {
  items: LayoutObject[]; live: boolean; low: boolean; limitCityScenery: boolean; onSelect?: (id: string) => void; renderFallback: (item: LayoutObject) => ReactNode;
}) {
  const root = useRef<Group>(null);
  const eye = useMemo(() => new Vector3(), []);
  const [near, setNear] = useState<ReadonlySet<string>>(() => new Set());
  // Use the fitted silhouettes until the camera approaches a textured placement.
  const distanceLimited = useMemo(() => new Set(items.filter(item =>
    (limitCityScenery && isCityScenery(item.piece)) || (live && (item.piece === TIMES_SQUARE_PIECE || isMooredMarinaBoat(item)))
  ).map(item => item.id)), [items, limitCityScenery, live]);
  const streamable = useMemo(() => items.filter(item => distanceLimited.has(item.id)
    && (!low || isMooredMarinaBoat(item))), [items, distanceLimited, low]);
  const previous = useRef({ distanceLimited, low, checked: -Infinity, eye: new Vector3(Infinity, 0, 0) });
  useFrame(({ camera, clock }) => {
    if (!streamable.length || !root.current || !stagingAssetsEnabled) return;
    if (previous.current.distanceLimited === distanceLimited && previous.current.low === low && clock.elapsedTime < previous.current.checked + .2) return;
    previous.current.checked = clock.elapsedTime;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    if (previous.current.distanceLimited === distanceLimited && previous.current.low === low && previous.current.eye.distanceToSquared(eye) < 1) return;
    previous.current = { distanceLimited, low, checked: clock.elapsedTime, eye: previous.current.eye.copy(eye) };
    const next = new Set(streamable.filter(item => nearScenery(item, eye, near.has(item.id), low)).map(item => item.id));
    if (next.size !== near.size || [...next].some(id => !near.has(id))) setNear(next);
  });
  return <group ref={root}>{items.map(item => <StagingSceneryPlacement key={item.id} item={item} live={live} low={low}
    detailed={!(low && item.piece === TIMES_SQUARE_PIECE) && (!distanceLimited.has(item.id) || ((!low || isMooredMarinaBoat(item)) && near.has(item.id)))} onSelect={onSelect}
    fallback={distanceLimited.has(item.id) || item.piece === TIMES_SQUARE_PIECE ||
      ["stage-prop-10","stage-prop-55","stage-prop-208","stage-prop-166"].includes(item.piece) ? <SceneryProxy item={item}/> : renderFallback(item)}/>)}</group>;
}
