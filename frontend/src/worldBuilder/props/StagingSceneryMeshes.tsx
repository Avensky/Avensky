import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { AnimationMixer, Mesh, Vector3, type Group, type Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import type { LayoutObject } from "../document/layoutDocument";
import { stagingSceneryFor, type StagingScenery } from "./stagingScenery";

export function SceneryVisual({ definition, url, live, phase=0, treeShadows=false }: { definition: StagingScenery; url: string; live: boolean; phase?:number; treeShadows?:boolean }) {
  const gltf = useAssetGLTF(url, false);
  const transform = useRef<Group>(null);
  const view = useMemo(() => {
    if (definition.node === undefined) {
      const view = definition.kind === "tree" ? clone(gltf.scene) : gltf.scene.clone(true);
      if (treeShadows) view.traverse(node => {
        if (node instanceof Mesh) { node.castShadow = true; node.receiveShadow = true; }
      });
      return view;
    }
    let source: Object3D | undefined;
    gltf.scene.traverse(node => {
      if (gltf.parser.associations.get(node)?.nodes === definition.node) source = node;
    });
    if (!source) throw new Error("Missing street-prop group " + definition.node);
    source.updateWorldMatrix(true, false);
    const instance = source.clone(true);
    instance.matrix.copy(source.matrixWorld);
    instance.matrixAutoUpdate = false;
    return instance;
  }, [definition, gltf, treeShadows]);
  const mixer = useMemo(() => gltf.animations[0] ? new AnimationMixer(view) : null, [gltf, view]);
  const reduced = useMemo(()=>window.matchMedia?.("(prefers-reduced-motion: reduce)"),[]);
  const modelPosition = useMemo(() => new Vector3(), []);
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
  useFrame(({ camera }, delta) => {
    if (!mixer || !transform.current) return;
    if (definition.kind==="tree" && (reduced?.matches || usePreferencesStore.getState().reducedMotion)) return;
    if (!live || transform.current.getWorldPosition(modelPosition).distanceToSquared(camera.position) < 90 ** 2) {
      mixer.update(Math.min(delta, .06));
    }
  });
  return <group ref={transform} position={offset} scale={scale} dispose={null}><primitive object={view}/></group>;
}

export function StagingSceneryMesh({ piece, live = false, fallback }: { piece: string; live?: boolean; fallback: ReactNode }) {
  const placement = useRef<Group>(null);
  const definition = stagingSceneryFor(piece);
  const [level, setLevel] = useState(0);
  const currentTier = useRef(0);
  const point = useMemo(() => new Vector3(), []);
  const available = definition?.urls.filter(assetAvailable);
  const lastTier = (available?.length ?? 1)-1;
  useFrame(({ camera }) => {
    if (!live || lastTier < 1 || !placement.current) return;
    const distance = placement.current.getWorldPosition(point).distanceTo(camera.position);
    const tier = currentTier.current;
    const change = distance > (tier === 0 ? 85 : 155) && tier < lastTier ? tier + 1
      : distance < (tier === 1 ? 68 : 130) && tier > 0 ? tier - 1 : tier;
    if (tier !== change) {
      currentTier.current = change;
      setLevel(change);
    }
  });
  if (!definition || !available?.length || !stagingAssetsEnabled) return fallback;
  const url = available[Math.min(lastTier,level)];
  return <group ref={placement}><AssetBoundary resetKey={url} fallback={fallback}>
    <Suspense fallback={fallback}><SceneryVisual definition={definition} url={url} live={live}/></Suspense>
  </AssetBoundary></group>;
}

export function StagingSceneryPlacement({ item, live, onSelect, fallback }: {
  item: LayoutObject; live: boolean; onSelect?: (id: string) => void; fallback: ReactNode;
}) {
  return <group position={item.position} rotation={[0, item.yaw*Math.PI/180, 0]} scale={item.size}
    onClick={onSelect ? event => {
      if (event.button === 0 && event.delta < 5) { event.stopPropagation(); onSelect(item.id); }
    } : undefined}>
    <StagingSceneryMesh piece={item.piece} live={live} fallback={fallback}/>
  </group>;
}
