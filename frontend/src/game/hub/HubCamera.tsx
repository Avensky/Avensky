import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Raycaster, Vector2, Vector3, type Group, type Object3D } from "three";
import { snapshotEntity, useNetworkStore, type PhysicsEntitySnapshot } from "../../store/session/networkStore";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { createPassengerCameraFocus } from "./hubPassengerCamera";
import { canDrive } from "../../controls/inputRouting";
import { advanceHubCameraYaw, setHubCameraLooking, setHubCameraYaw, turnHubCamera } from "./hubControls";
import { hubPositionJump } from "./hubMovement";
import { supportsHubWalking, updateHubTarget, useHubStore, type HubTarget } from "./hubStore";
import { canReachHubCar, pickHubCar } from "./hubTargeting";
import { canFlipOnFoot } from "../../ui/Cockpit/roadsidePrompt";
import { getBoundHubQuest } from "./hubQuestBinding";
import { nearbyQuestTarget, pickQuestTarget, questTarget } from "./hubQuestTargeting";
import { getBoundUri } from "./uriPrologueBinding";
import { URI_ANCHOR } from "./uriPrologueModel";
import { HubCameraObstruction } from "./hubCameraObstruction";
import { hubTransitionLocked, readHubTransitionFocus } from "./hubTransitionStore";
import { recordAppliedPlayerCamera } from "../modes/tools/worldEntryReadiness";

function carTarget(car: PhysicsEntitySnapshot, feet: number[]): HubTarget {
  return { id: car.id, label: car.vehicle_id === "brz" ? "BRZ" : (car.vehicle_id ?? "Vehicle").toUpperCase(),
    kind: "vehicle", reachable: canReachHubCar(feet, car), rollover: canFlipOnFoot(feet, car) };
}

function pickableObject(object: Object3D) {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (typeof node.userData.interactionLabel === "string") return { node, label: node.userData.interactionLabel };
  }
  if (object.name && !/ground|floor|road|terrain|collider|marker|sky|^mesh/i.test(object.name))
    return { node: object, label: object.name.replaceAll("_", " ").slice(0, 50) };
}

export function HubCamera({ player }: { player: string }) {
  const { gl, camera, scene } = useThree();
  const aim = useRef(new Vector3()), eye = useRef(new Vector3()), targetPosition = useRef(new Vector3());
  const lookOffset = useRef(new Vector3());
  const passengerFocus = useMemo(() => createPassengerCameraFocus(), []);
  const readPose = useFleetPoseReader();
  const obstruction = useRef<HubCameraObstruction | null>(null);
  if (obstruction.current === null) obstruction.current = new HubCameraObstruction();
  const ray = useRef(new Raycaster()), ndc = useRef(new Vector2());
  const marker = useRef<Group>(null);
  const lastFeet = useRef<readonly number[] | undefined>(undefined), elapsed = useRef(0);
  const world = useRef<number | null>(null);
  useEffect(() => { lastFeet.current = undefined; }, [camera, player]);
  useEffect(() => {
    let pointer: { id: number; x: number; y: number; travel: number } | undefined;
    const down = (event: PointerEvent) => {
      if (!canDrive() || hubTransitionLocked(player) || pointer || event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: 0 };
      setHubCameraLooking(true);
      gl.domElement.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (!pointer || event.pointerId !== pointer.id || !canDrive() || hubTransitionLocked(player)) return;
      const dx = event.clientX - pointer.x;
      pointer.travel += Math.hypot(dx, event.clientY - pointer.y);
      if (pointer.travel > 6) turnHubCamera(-dx * .009);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const tap = event.type === "pointerup" && pointer.travel < 6 && canDrive() && !hubTransitionLocked(player);
      pointer = undefined;
      setHubCameraLooking(false);
      if (!tap) return;
      const actor = useHubStore.getState().actors[player];
      if (!actor) return;
      const bounds = gl.domElement.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      ndc.current.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
      ray.current.setFromCamera(ndc.current, camera);
      const chosen = pickHubCar(ray.current.ray, useNetworkStore.getState().snapshot?.entities ?? []);
      const quest = getBoundHubQuest();
      const uri = getBoundUri();
      const questHit = pickQuestTarget(ray.current.ray, quest, actor.feet, 12, uri);
      if (questHit && (!chosen || questHit.distance < chosen.distance)) {
        updateHubTarget("selected", questHit.target);
        return;
      }
      if (chosen) {
        updateHubTarget("selected", carTarget(chosen.car, actor.feet));
        return;
      }
      // Props are inspected on taps only. Continuous targeting uses the compact car bounds.
      ray.current.far = 12;
      const hit = ray.current.intersectObjects(scene.children, true).find(item => item.object.visible);
      const object = hit && pickableObject(hit.object);
      updateHubTarget("selected", object ? { id: object.node.uuid, label: object.label, kind: "object", reachable: false } : null);
    };
    const bounds = gl.domElement;
    bounds.addEventListener("pointerdown", down);
    bounds.addEventListener("pointermove", move);
    bounds.addEventListener("pointerup", up);
    bounds.addEventListener("pointercancel", up);
    bounds.addEventListener("lostpointercapture", up);
    return () => {
      setHubCameraLooking(false);
      if (pointer && bounds.hasPointerCapture(pointer.id)) bounds.releasePointerCapture(pointer.id);
      bounds.removeEventListener("pointerdown", down);
      bounds.removeEventListener("pointermove", move);
      bounds.removeEventListener("pointerup", up);
      bounds.removeEventListener("pointercancel", up);
      bounds.removeEventListener("lostpointercapture", up);
    };
  }, [camera, gl, player, scene]);
  useFrame(({ camera, clock }, delta) => {
    const hub = useHubStore.getState(), actor = hub.actors[player];
    if (!actor) { lastFeet.current = undefined; return; }
    const transitionFocus = readHubTransitionFocus(player);
    const taxi = actor.taxi;
    const driver = taxi?.stage === "riding" ? taxi.driver : undefined;
    const carrier = driver && snapshotEntity(useNetworkStore.getState().snapshot, driver);
    const pose = driver && readPose(driver);
    const passenger = carrier && pose && taxi?.seat
      ? passengerFocus(carrier.vehicle_id, taxi.seat, pose, modelOffset(carrier, lookOffset.current)) : undefined;
    const focus = passenger?.position ?? targetPosition.current.fromArray(transitionFocus ?? actor.feet)
      .addScaledVector(camera.up, transitionFocus ? -.2 : 1.04);
    const heading = passenger?.yaw ?? actor.yaw;
    if (world.current !== hub.world || hubPositionJump(lastFeet.current, actor.feet)) {
      setHubCameraYaw(heading);
      obstruction.current!.invalidate();
      world.current = hub.world;
      aim.current.copy(focus);
      eye.current.copy(aim.current).add(lookOffset.current.set(-Math.sin(heading) * 4.8, 2.0, -Math.cos(heading) * 4.8));
    }
    lastFeet.current = actor.feet;
    const yaw = advanceHubCameraYaw(heading, delta);
    const speed = 1 - Math.exp(-delta * 12);
    // The shared vehicle pose already interpolates road motion. A second
    // walking-camera filter would put a passenger metres behind at speed.
    const follow = passenger ? 1 : speed;
    aim.current.lerp(focus, follow);
    eye.current.lerp(targetPosition.current.copy(aim.current).add(lookOffset.current.set(-Math.sin(yaw) * 4.8, 2.0, -Math.cos(yaw) * 4.8)), follow);
    obstruction.current!.constrain(aim.current, eye.current, scene.children, undefined, driver);
    camera.position.copy(eye.current);
    camera.lookAt(aim.current);
    camera.updateMatrixWorld(true);
    recordAppliedPlayerCamera(camera, clock.elapsedTime, player, undefined, "walking");
    if (taxi?.stage === "riding") {
      if (marker.current) marker.current.visible = false;
      return;
    }

    const vehicles = useNetworkStore.getState().snapshot?.entities ?? [];
    const target = hub.selected?.kind === "vehicle" ? hub.selected : hub.selected ? null : hub.nearby;
    const car = target && vehicles.find(row => row.id === target.id);
    if (marker.current) {
      marker.current.visible = Boolean(car);
      if (car) {
        marker.current.position.fromArray(car.position);
        marker.current.position.y -= .22;
      }
    }
    elapsed.current += delta;
    if (elapsed.current < .1) return;
    elapsed.current = 0;
    if (hub.selected?.kind === "vehicle") updateHubTarget("selected", car ? carTarget(car, actor.feet) : null);
    const quest = getBoundHubQuest();
    const uri = getBoundUri();
    if (hub.selected?.kind === "quest") {
      const selected = questTarget(quest, hub.selected.id, actor.feet, uri);
      // Leave an old focus behind when walking away, so a tapped crate cannot
      // block the next conversation or the player's parked car.
      const p = hub.selected.id === URI_ANCHOR ? uri?.npc.position : quest && (hub.selected.id === "quest-inez" ? quest.npc.position : quest.shipment.position);
      updateHubTarget("selected", selected && p && Math.hypot(actor.feet[0] - p[0], actor.feet[2] - p[2]) < 6 ? selected : null);
    }
    ray.current.ray.origin.fromArray(actor.feet).addScaledVector(camera.up, .66);
    ray.current.ray.direction.set(Math.sin(yaw), 0, Math.cos(yaw));
    const aimed = pickHubCar(ray.current.ray, vehicles, 5);
    const aimedQuest = pickQuestTarget(ray.current.ray, quest, actor.feet, 5, uri);
    const own = vehicles.find(row => row.id === player && supportsHubWalking(row.vehicle_id));
    const nearby = aimed?.car ?? (own && canReachHubCar(actor.feet, own) ? own : undefined);
    const questNearby = nearbyQuestTarget(quest, actor.feet, uri);
    if (hub.selected?.kind === "object" && (questNearby || nearby && (canReachHubCar(actor.feet, nearby) || canFlipOnFoot(actor.feet, nearby)))) updateHubTarget("selected", null);
    updateHubTarget("nearby", aimedQuest && (!aimed || aimedQuest.distance < aimed.distance) ? aimedQuest.target
      : nearby ? carTarget(nearby, actor.feet) : questNearby ?? null);
  }, -1);
  return <group ref={marker} visible={false} name="hub-selected-vehicle">
    <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
      <ringGeometry args={[1.25, 1.31, 36]} /><meshBasicMaterial color="#81e6c9" transparent opacity={.78} depthWrite={false} />
    </mesh>
  </group>;
}
