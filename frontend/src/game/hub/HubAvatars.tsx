import { useCallback, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { useShallow } from "zustand/react/shallow";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useHubStore, type HubActor } from "./hubStore";
import type { CharacterLook } from "../characters/characterCatalog";
import type { DriverAppearance } from "../characters/driverAppearance";
import { useUriStore } from "./uriPrologueStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useBoundUri } from "./uriPrologueBinding";
import { HubCharacter } from "./HubCharacter";
import { hubCharacterChoice, hubCharacterLook } from "./hubCharacterLook";
import type { HubGesture } from "./hubCharacterMotion";
import { useHubTransitionStore } from "./hubTransitionStore";

export type { HubGesture } from "./hubCharacterMotion";

export function HubAvatar({ id, pose, appearance, look: authoredLook, gesture }: {
  id: string; pose?: HubActor; appearance?: DriverAppearance; look?: CharacterLook; gesture?: HubGesture;
}) {
  const root = useRef<Group>(null);
  const destination = useRef(new Vector3());
  const posed = useRef(false);
  const playerId = useNetworkStore(s => s.playerId);
  const networkAppearance = useNetworkStore(useShallow(s => snapshotEntity(s.snapshot, id)?.driver));
  const authoritative = useHubStore(s => s.characters[id]);
  const local = useSocialStore(s => id === playerId ? selectEquippedCharacter(s) : undefined);
  const driver = appearance ?? networkAppearance;
  const choice = useMemo(() => hubCharacterChoice({ authoritative, local, appearance: driver }), [authoritative, local, driver]);
  const look = useMemo(() => authoredLook ?? hubCharacterLook(choice,
    choice === authoritative || choice === local ? undefined : driver), [authoredLook, choice, authoritative, local, driver]);
  const readActor = useCallback(() => pose ?? useHubStore.getState().actors[id], [pose, id]);
  useFrame((_, delta) => {
    const state = readActor();
    if (!root.current) return;
    root.current.visible = Boolean(state);
    if (!state) return;
    const alpha = state.transition || !posed.current ? 1 : 1 - Math.exp(-delta * 16);
    root.current.position.lerp(destination.current.fromArray(state.feet), alpha);
    root.current.rotation.y += Math.atan2(Math.sin(state.yaw - root.current.rotation.y), Math.cos(state.yaw - root.current.rotation.y)) * alpha;
    posed.current = true;
  }, -2);
  return <group ref={root} name={`hub-avatar-${id}`}>
    <HubCharacter look={look} actorId={id} readActor={readActor} gesture={gesture} allowLocalAssetFiles={id === playerId && !authoredLook} />
  </group>;
}

export function HubAvatars() {
  const ids = useHubStore(useShallow(s => Object.keys(s.actors)));
  const preparingId = useHubTransitionStore(s => (s.preparing ?? s.awaiting)?.actorId);
  const toss = useUriStore(s => s.toss);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const uri = useBoundUri();
  const shown = preparingId && !ids.includes(preparingId) ? [...ids, preparingId] : ids;
  return shown.map(id => <HubAvatar key={id} id={id}
    gesture={uri && !reduced && toss?.event.player_id === id ? { kind: "catch", startedAt: toss.startedAt } : undefined} />);
}
