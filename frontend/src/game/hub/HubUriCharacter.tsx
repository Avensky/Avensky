import { Suspense, useCallback, useEffect, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { assetAvailable, assetReleaseId } from "../../assets/runtimeAssets";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useCommittedResource } from "../characters/useCommittedResource";
import type { HubGesture } from "./hubCharacterMotion";
import type { QuestPosition } from "./hubQuestModel";
import { prepareUriCharacter, URI_CHARACTER_URL } from "./uriCharacterMotion";

type Props = { position: QuestPosition; yaw: number; gesture?: HubGesture; fallback: ReactNode };

function FailedUri({ children }: { children: ReactNode }) {
  // A failed release/load is isolated to this NPC. A later hub entry may
  // retry, but ordinary renders and frames never create a request loop.
  useEffect(() => () => useAssetGLTF.clear(URI_CHARACTER_URL), []);
  return children;
}

function ReadyUri({ position, yaw, gesture, fallback }: Props) {
  const { scene, animations } = useAssetGLTF(URI_CHARACTER_URL);
  const create = useCallback(() => prepareUriCharacter(scene, animations), [scene, animations]);
  const model = useCommittedResource(create);
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  useFrame((_, delta) => model?.update(delta, gesture, performance.now(), reducedMotion));
  if (!model) return fallback;
  return <group name="hub-avatar-uri" position={[...position]} rotation={[0, yaw * Math.PI / 180, 0]}>
    <primitive object={model.root} dispose={null} />
  </group>;
}

/** Uri's presentation changes independently of his stable NPC/quest identity.
 * The confirmed world actor supplies placement and gesture timestamps; this
 * component only renders an authored standing rig. */
export function HubUriCharacter(props: Props) {
  if (!assetAvailable(URI_CHARACTER_URL)) return props.fallback;
  return <AssetBoundary resetKey={assetReleaseId ?? URI_CHARACTER_URL} fallback={<FailedUri>{props.fallback}</FailedUri>}>
    <Suspense fallback={props.fallback}><ReadyUri {...props} /></Suspense>
  </AssetBoundary>;
}
