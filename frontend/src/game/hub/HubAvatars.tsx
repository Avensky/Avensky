import { LongbedDelivery } from "../../world/LongbedDelivery";
import { createHubPullUp } from "./hubPullUp";
import { hubSteeringYaw } from "./hubControls";
import { hubPositionJump } from "./hubMovement";
import { useHubAvatarLook } from "./useHubAvatarLook";
import { useCallback, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { useShallow } from "zustand/react/shallow";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { useHubStore, type HubActor } from "./hubStore";
import type { CharacterLook } from "../characters/characterCatalog";
import type { DriverAppearance } from "../characters/driverAppearance";
import { useUriStore } from "./uriPrologueStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useBoundUri } from "./uriPrologueBinding";
import { TaxiPickupCars } from "./TaxiPickupCar";
import { HubCharacter } from "./HubCharacter";
import type { HubGesture } from "./hubCharacterMotion";
import { useHubTransitionStore } from "./hubTransitionStore";
import { createRosterSelector, type RosterEntity } from "../../vehicles/rosterSelector";
import { useMotionView } from "../../store/session/networkViews";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { useVisualAlignmentStore } from "../../store/presentation/visualAlignmentStore";

export type { HubGesture } from "./hubCharacterMotion";

export function HubAvatar({ id, pose, appearance, look: authoredLook, gesture, drivingCar }: {
  id: string; pose?: HubActor; appearance?: DriverAppearance; look?: CharacterLook; gesture?: HubGesture; drivingCar?: RosterEntity;
}) {
  const root = useRef<Group>(null);
  const pullUp = useMemo(() => createHubPullUp(), []);
  const destination = useRef(new Vector3());
  const lastFeet = useRef<readonly number[] | undefined>(undefined);
  const { look, local } = useHubAvatarLook(id, appearance, authoredLook);
  const readActor = useCallback(() => pose ?? useHubStore.getState().actors[id], [pose, id]);
  const readVehicle = useCallback(() => drivingCar && snapshotEntity(useNetworkStore.getState().snapshot, id)?.driver
    ? drivingCar : undefined, [drivingCar, id]);
  const readPose = useFleetPoseReader();
  const offset = useRef(new Vector3());
  useFrame((_, delta) => {
    const state = readActor();
    if (!root.current) return;
    const lifting = pullUp.update(delta, state, root.current.position);
    const vehicle = !state && readVehicle() ? readPose(id) : undefined;
    root.current.visible = Boolean(state || vehicle) && state?.taxi?.stage !== "riding";
    if (!root.current.visible) { lastFeet.current = undefined; return; }
    if (vehicle && drivingCar) {
      root.current.position.fromArray(vehicle.position); root.current.quaternion.fromArray(vehicle.rotation);
      modelOffset(drivingCar, offset.current);
      if (drivingCar.vehicle_id === "tank" && useVisualAlignmentStore.getState().reports[id]?.model !== "tank") offset.current.y -= .013059604912996;
      root.current.position.add(offset.current.applyQuaternion(root.current.quaternion));
      lastFeet.current = undefined;
      return;
    }
    if (!state) return;
    const snap = state.transition || hubPositionJump(lastFeet.current, state.feet);
    const alpha = snap ? 1 : 1 - Math.exp(-delta * 16);
    if (!lifting) root.current.position.lerp(destination.current.fromArray(state.feet), alpha);
    const yaw = root.current.rotation.y + Math.atan2(Math.sin(state.yaw - root.current.rotation.y), Math.cos(state.yaw - root.current.rotation.y)) * alpha;
    // A preparing presenter may have just followed a pitched/rolled vehicle.
    // Authoritative walking actors are upright, with yaw as their only angle.
    root.current.rotation.set(0, pose ? yaw : hubSteeringYaw(state) ?? yaw, 0);
    lastFeet.current = state.feet;
  }, -20);
  return <group ref={root} name={`hub-avatar-${id}`}>
    <HubCharacter heroOnly={!!drivingCar} pullUp={pullUp} look={look} actorId={id} readActor={readActor} readVehicle={drivingCar ? readVehicle : undefined}
      gesture={gesture} allowLocalAssetFiles={local} />
  </group>;
}

export function HubAvatars() {
  // While booked, the seat presenter owns the rider, including the local hero lease.
  const ids = useHubStore(useShallow(s => Object.keys(s.actors).filter(id => s.actors[id].taxi?.stage !== "riding")));
  const preparingId = useHubTransitionStore(s => (s.preparing ?? s.awaiting)?.actorId);
  const cars = useMotionView(useMemo(() => createRosterSelector(), []));
  const preparingCar = preparingId ? cars.find(car => car.id === preparingId) : undefined;
  const toss = useUriStore(s => s.toss);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const uri = useBoundUri();
  const shown = preparingId && !ids.includes(preparingId) ? [...ids, preparingId] : ids;
  const kayakGuests = useNetworkStore(useShallow(s => s.snapshot?.entities.flatMap(e => e.paddle_crew ? [e.paddle_crew[0]] : []) ?? []));
  return <><TaxiPickupCars /><LongbedDelivery />{shown.filter(id => !kayakGuests.includes(id)).map(id => <HubAvatar key={id} id={id}
    drivingCar={id === preparingId ? preparingCar : undefined}
    gesture={uri && !reduced && toss?.event.player_id === id ? { kind: "catch", startedAt: toss.startedAt } : undefined} />)}</>;
}
