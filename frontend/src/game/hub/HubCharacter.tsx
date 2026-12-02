import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh, Vector3, type Object3D } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { usesFittedAnimation } from "../characters/animationFit";
import { installedHairStyles, type CharacterLook } from "../characters/characterCatalog";
import packTops from "../../../../packages/wardrobe-catalog/pack7-top-exports.json";
import { localHairUrl, restoreHairFile, subscribeHairFiles } from "../characters/previewHairFile";
import { useCommittedResource } from "../characters/useCommittedResource";
import { applyVillagerLook, prepareVillager, villagerModelUrl } from "../characters/villagerModel";
import type { WardrobeRemoval } from "../characters/wardrobeGarments";
import { resolveWardrobePreview, type WardrobeAssetSources, type WardrobePreview } from "../characters/wardrobePreviewAssets";
import { createHubCharacterMotion, type HubGesture } from "./hubCharacterMotion";
import type { HubActor } from "./hubStore";
import { hubTransitionAssetPending, hubTransitionAssetReady, hubTransitionSeconds, setHubTransitionFocus, useHubTransitionStore } from "./hubTransitionStore";
import { readHubVehicleRig } from "./hubVehicleRig";
import { createHubVehiclePerformance } from "./hubVehiclePerformance";

type AssetReady = (url: string, scene: Object3D | null) => void;
type Playback = { actorId: string; readActor: () => HubActor | undefined; gesture?: HubGesture };

function HeroAsset({ url, onReady }: { url: string; onReady: AssetReady }) {
  const { scene } = useAssetGLTF(url);
  useLayoutEffect(() => onReady(url, scene), [url, scene, onReady]);
  return null;
}

function FailedAsset({ url, onReady }: { url: string; onReady: AssetReady }) {
  useLayoutEffect(() => onReady(url, null), [url, onReady]);
  // Keep this actor's settled failure, but do not leave a rejected global GLTF
  // promise cached forever. A later actor/re-entry may make one fresh attempt.
  useEffect(() => () => useAssetGLTF.clear(url), [url]);
  return null;
}

/** An asset failure stays local to this actor. The ground marker retains the
 * actor's position while the world and existing interaction targets stay live.
 */
function HeroStatus({ actorId, failed = false }: { actorId: string; failed?: boolean }) {
  return <group name={`hub-character-${failed ? "unavailable" : "loading"}-${actorId}`}>
    <mesh position={[0, .015, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
      <ringGeometry args={[.22, .26, 16]} /><meshBasicMaterial color={failed ? "#d58b66" : "#e3ba70"} transparent opacity={.65} depthWrite={false} />
    </mesh>
  </group>;
}

function ReadyHero({ preview, canPrepare, actorId, readActor, gesture }: Playback & { preview: WardrobePreview; canPrepare: boolean }) {
  const { scene, look, hairSource, garments, garmentBody, corsetScene, corsetSet } = preview;
  const removedKey = look.removedClothing.join("|");
  const removedClothing = useMemo(() => removedKey ? removedKey.split("|") as WardrobeRemoval[] : [], [removedKey]);
  const fitted = usesFittedAnimation(look);
  const create = useCallback(() => {
    const model = prepareVillager(scene, {
      female: look.female, animateFace: true, fitted, garments, garmentBody, hairSource, removedClothing,
      corsetSource: corsetScene && corsetSet ? { set: corsetSet, scene: corsetScene } : undefined,
    });
    try {
      model.root.userData.hubActorId = actorId;
      model.root.traverse(object => { if (object instanceof Mesh) object.raycast = () => {}; });
      const motion = createHubCharacterMotion(model.root);
      let transitionPlayback: ReturnType<typeof createHubVehiclePerformance>;
      const focus = new Vector3();
      return { model,
        applyLook(nextLook: CharacterLook) {
          applyVillagerLook(model, nextLook);
          // The catalog keeps Vesper's bonnet. Authored NPC/legacy looks opt
          // out on this owned clone, without changing the creator's defaults.
          if (nextLook.appearance.headwear === "none" && model.hat) model.hat.visible = false;
        },
        update(delta: number, actor: HubActor, gesture?: HubGesture) {
          const transition = useHubTransitionStore.getState().transitions[actorId];
          const rig = readHubVehicleRig(actorId);
          if (transitionPlayback && transitionPlayback.transition !== transition) {
            transitionPlayback.stop(); transitionPlayback = undefined; setHubTransitionFocus(actorId);
          }
          if (transition && rig && !transitionPlayback)
            transitionPlayback = createHubVehiclePerformance(model.root, rig, transition, actor, motion);
          model.root.visible = !transition || Boolean(transitionPlayback);
          if (transitionPlayback) {
            transitionPlayback.sample(hubTransitionSeconds(transition!), delta);
            const head = model.root.getObjectByName("head") ?? model.root;
            head.getWorldPosition(focus);
            setHubTransitionFocus(actorId, focus.toArray());
          } else if (!transition) motion.update(delta, actor, gesture);
          model.detachedCorset?.updateShoulders?.();
        },
        dispose() { transitionPlayback?.stop(); setHubTransitionFocus(actorId); motion.dispose(); model.dispose(); },
      };
    } catch (error) {
      model.dispose();
      throw error;
    }
  }, [scene, look.female, fitted, garments, garmentBody, hairSource, removedClothing, corsetScene, corsetSet, actorId]);
  const resources = useCommittedResource(create);
  const preparing = useHubTransitionStore(s => s.preparing?.actorId === actorId);
  useLayoutEffect(() => {
    resources?.applyLook(look);
  }, [resources, look]);
  useLayoutEffect(() => {
    if (resources && preparing && canPrepare) hubTransitionAssetReady(actorId, "hero");
    else if (preparing) hubTransitionAssetPending(actorId, "hero");
    return () => hubTransitionAssetPending(actorId, "hero");
  }, [resources, preparing, canPrepare, actorId]);
  useFrame((_, delta) => {
    const actor = readActor();
    if (actor) resources?.update(delta, actor, gesture);
  });
  return resources ? <primitive object={resources.model.root} dispose={null} /> : null;
}

/** One cloned full hero per actor; shared GLTF sources stay in the asset cache.
 * This renderer has no garage boarding, fitting, turntable or emote state.
 */
export function HubCharacter({ look, allowLocalAssetFiles = false, ...playback }: Playback & {
  look: CharacterLook; allowLocalAssetFiles?: boolean;
}) {
  const [active, setActive] = useState<WardrobePreview>();
  const [sources, setSources] = useState<WardrobeAssetSources>({});
  const onReady = useCallback<AssetReady>((url, scene) => setSources(current => current[url] === scene
    ? current : { ...current, [url]: scene }), []);
  const fileStyle = allowLocalAssetFiles
    ? installedHairStyles(look.character.id).find(style => style.previewFromFile && style.id === look.appearance.hair) : undefined;
  const topFile = allowLocalAssetFiles ? packTops.find(item => item.id === look.garments?.top) : undefined;
  const hairFileUrl = useSyncExternalStore(subscribeHairFiles, () => fileStyle && localHairUrl(fileStyle), () => undefined);
  const topFileUrl = useSyncExternalStore(subscribeHairFiles, () => topFile && localHairUrl(topFile), () => undefined);
  useEffect(() => { if (fileStyle) void restoreHairFile(fileStyle); }, [fileStyle]);
  useEffect(() => { if (topFile) void restoreHairFile(topFile); }, [topFile]);
  const preferredUrl = villagerModelUrl(look, "portrait");
  const resolved = useMemo(() => preferredUrl ? resolveWardrobePreview({
    preferredUrl, look, kind: "portrait", villageKind: "portrait", sources, previous: active,
    allowStockHair: true, hairFileUrl, topFileUrl,
  }) : { scene: null, pendingUrls: [], unavailable: true, preview: undefined, optionalHairUrl: undefined },
  [preferredUrl, look, sources, active, hairFileUrl, topFileUrl]);
  // Keep a complete dressed rig while its replacement is loading. The resolver
  // stabilizes preview references, including dye-only edits of the same rig.
  if (resolved.preview !== active) setActive(resolved.preview);
  const failed = resolved.scene === null;
  const shown = active && (!failed || active.look.character.id === look.character.id) ? active : undefined;
  const urls = [...resolved.pendingUrls, ...(resolved.optionalHairUrl ? [resolved.optionalHairUrl] : [])];
  return <>
    {[...new Set(urls)].map(url => <AssetBoundary key={url} fallback={<FailedAsset url={url} onReady={onReady} />}>
      <Suspense fallback={null}><HeroAsset url={url} onReady={onReady} /></Suspense>
    </AssetBoundary>)}
    {shown ? <AssetBoundary key={shown.scene.uuid} fallback={<HeroStatus actorId={playback.actorId} failed />} resetKey={shown.look.outfit.id}>
      <ReadyHero preview={shown} canPrepare={shown.look === look && !resolved.pendingUrls.length && !resolved.unavailable} {...playback} />
    </AssetBoundary> : <HeroStatus actorId={playback.actorId} failed={failed} />}
  </>;
}
