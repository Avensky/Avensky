import { useCallback, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { useShallow } from "zustand/react/shallow";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { canUseDeviceCharacter, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useHubStore, type HubActor } from "./hubStore";
import type { CharacterLook } from "../characters/characterCatalog";
import type { DriverAppearance } from "../characters/driverAppearance";
import { useUriStore } from "./uriPrologueStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useBoundUri } from "./uriPrologueBinding";
import { TaxiPickupCars } from "./TaxiPickupCar";
import { HubCharacter } from "./HubCharacter";
import { hubCharacterChoice, hubCharacterLook } from "./hubCharacterLook";
import type { HubGesture } from "./hubCharacterMotion";
import { useHubTransitionStore } from "./hubTransitionStore";
import { createRosterSelector, type RosterEntity } from "../../vehicles/rosterSelector";
import { useMotionView } from "../../store/session/networkViews";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { useVisualAlignmentStore } from "../../store/presentation/visualAlignmentStore";
import { useLocalCharacter } from "../characters/deviceCharacter";

export type { HubGesture } from "./hubCharacterMotion";

export function HubAvatar({ id, pose, appearance, look: authoredLook, gesture, drivingCar }: {
  id: string; pose?: HubActor; appearance?: DriverAppearance; look?: CharacterLook; gesture?: HubGesture; drivingCar?: RosterEntity;
}) {
  const root = useRef<Group>(null);
  const destination = useRef(new Vector3());
  const posed = useRef(false);
  const playerId = useNetworkStore(s => s.playerId);
  const networkAppearance = useNetworkStore(useShallow(s => snapshotEntity(s.snapshot, id)?.driver));
  const authoritative = useHubStore(s => s.characters[id]);
  const device = useSocialStore(s => id === playerId && !authoredLook && canUseDeviceCharacter(s));
  const saved = useLocalCharacter(device);
  const equipped = useSocialStore(s => id === playerId ? selectEquippedCharacter(s) : undefined);
  const local = id === playerId && !authoredLook ? equipped ?? saved : undefined;
  const driver = appearance ?? networkAppearance;
  const choice = useMemo(() => hubCharacterChoice({ authoritative, local, appearance: driver }), [authoritative, local, driver]);
  const look = useMemo(() => authoredLook ?? hubCharacterLook(choice,
    choice === authoritative || choice === local ? undefined : driver), [authoredLook, choice, authoritative, local, driver]);
  const readActor = useCallback(() => pose ?? useHubStore.getState().actors[id], [pose, id]);
  const readVehicle = useCallback(() => drivingCar && snapshotEntity(useNetworkStore.getState().snapshot, id)?.driver
    ? drivingCar : undefined, [drivingCar, id]);
  const readPose = useFleetPoseReader();
  const offset = useRef(new Vector3());
  useFrame((_, delta) => {
    const state = readActor();
    if (!root.current) return;
    const vehicle = !state && readVehicle() ? readPose(id) : undefined;
    root.current.visible = Boolean(state || vehicle) && state?.taxi?.stage !== "riding";
    if (state?.taxi?.stage === "riding") { posed.current = false; return; }
    if (vehicle && drivingCar) {
      root.current.position.fromArray(vehicle.position); root.current.quaternion.fromArray(vehicle.rotation);
      modelOffset(drivingCar, offset.current);
      if (drivingCar.vehicle_id === "tank" && useVisualAlignmentStore.getState().reports[id]?.model !== "tank") offset.current.y -= .013059604912996;
      root.current.position.add(offset.current.applyQuaternion(root.current.quaternion));
      posed.current = false;
      return;
    }
    if (!state) return;
    const alpha = state.transition || !posed.current ? 1 : 1 - Math.exp(-delta * 16);
    root.current.position.lerp(destination.current.fromArray(state.feet), alpha);
    const yaw = root.current.rotation.y + Math.atan2(Math.sin(state.yaw - root.current.rotation.y), Math.cos(state.yaw - root.current.rotation.y)) * alpha;
    // A preparing presenter may have just followed a pitched/rolled vehicle.
    // Authoritative walking actors are upright, with yaw as their only angle.
    root.current.rotation.set(0, yaw, 0);
    posed.current = true;
  }, -20);
  return <group ref={root} name={`hub-avatar-${id}`}>
    <HubCharacter look={look} actorId={id} readActor={readActor} readVehicle={drivingCar ? readVehicle : undefined}
      gesture={gesture} allowLocalAssetFiles={id === playerId && !authoredLook} />
  </group>;
}

export function HubAvatars() {
  const ids = useHubStore(useShallow(s => Object.keys(s.actors)));
  const preparingId = useHubTransitionStore(s => (s.preparing ?? s.awaiting)?.actorId);
  const cars = useMotionView(useMemo(() => createRosterSelector(), []));
  const preparingCar = preparingId ? cars.find(car => car.id === preparingId) : undefined;
  const toss = useUriStore(s => s.toss);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const uri = useBoundUri();
  const shown = preparingId && !ids.includes(preparingId) ? [...ids, preparingId] : ids;
  return <><TaxiPickupCars />{shown.map(id => <HubAvatar key={id} id={id}
    drivingCar={id === preparingId ? preparingCar : undefined}
    gesture={uri && !reduced && toss?.event.player_id === id ? { kind: "catch", startedAt: toss.startedAt } : undefined} />)}</>;
}
