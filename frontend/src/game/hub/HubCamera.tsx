import { advanceBusMotion } from "../../vehicles/bus/busMotion";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { setback } from "../../worldBuilder/props/parkBench";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Raycaster, Vector2, Vector3, type Group, type Object3D } from "three";
import { snapshotEntity, useNetworkStore, type PhysicsEntitySnapshot } from "../../store/session/networkStore";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { createPassengerCameraFocus } from "./hubPassengerCamera";
import { canDrive } from "../../controls/inputRouting";
import { installHeldMouseTurn, MOUSE_TURN_RADIANS } from "../../controls/heldMouseTurn.ts";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { advanceHubCameraYaw, canSteerHubWalker, hubSteeringYaw, setHubCameraLooking, setHubCameraYaw, turnHubCamera, turnHubWalker } from "./hubControls";
import { hubPositionJump } from "./hubMovement";
import { supportsHubWalking, updateHubTarget, useHubStore, type HubTarget } from "./hubStore";
import { canReachHubCar, pickHubCar } from "./hubTargeting";
import { canFlipOnFoot } from "../../ui/Cockpit/roadsidePrompt";
import { getBoundHubQuest } from "./hubQuestBinding";
import { nearbyQuestTarget, pickQuestTarget, questTarget } from "./hubQuestTargeting";
import { getBoundUri } from "./uriPrologueBinding";
import { URI_ANCHOR } from "./uriPrologueModel";
import { HubCameraObstruction } from "./hubCameraObstruction";
import { hubTransitionLocked, readHubTransitionFocus, useHubTransitionStore } from "./hubTransitionStore";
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
  const seated = useRef(0);
  const systemMotion = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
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
      if ((event.pointerType !== "touch" && event.pointerType !== "pen") ||
          !canDrive() || hubTransitionLocked(player) || pointer || event.button !== 0) return;
      mouse.cancel();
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
      if (tap) select(event.clientX, event.clientY);
    };
    const select = (clientX: number, clientY: number) => {
      const actor = useHubStore.getState().actors[player];
      if (!actor) return;
      const bounds = gl.domElement.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      ndc.current.set((clientX - bounds.left) / bounds.width * 2 - 1, 1 - (clientY - bounds.top) / bounds.height * 2);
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
    const enabled = () => !pointer && canSteerHubWalker(player);
    const mouse = installHeldMouseTurn(bounds, {
      enabled, turn: dx => turnHubWalker(-dx * MOUSE_TURN_RADIANS), tap: select,
    });
    // A menu can open without another pointer event. Release immediately,
    // and never carry a held turn through travel, vehicle entry or a fall.
    const check = () => { if (!enabled()) mouse.cancel(); };
    const releaseUI = useUIStore.subscribe(check);
    const releaseKeyboard = useTextKeyboardStore.subscribe(check);
    const releaseEditor = useGameStore.subscribe(check);
    const releaseTransition = useHubTransitionStore.subscribe(() => {
      if (hubTransitionLocked(player)) mouse.cancel();
    });
    const releaseConnection = useNetworkStore.subscribe((state, previous) => {
      if (!state.connected || state.playerId !== player || state.room_id !== previous.room_id) mouse.cancel();
    });
    const releaseActor = useHubStore.subscribe((state, previous) => {
      const actor = state.actors[player];
      if (!actor || state.world !== previous.world || hubPositionJump(previous.actors[player]?.feet, actor.feet)) mouse.cancel();
      else if (actor !== previous.actors[player] || state.pending !== previous.pending) check();
    });
    bounds.addEventListener("pointerdown", down);
    bounds.addEventListener("pointermove", move);
    bounds.addEventListener("pointerup", up);
    bounds.addEventListener("pointercancel", up);
    bounds.addEventListener("lostpointercapture", up);
    return () => {
      releaseUI(); releaseKeyboard(); releaseEditor(); releaseTransition(); releaseConnection(); releaseActor();
      mouse();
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
    const jump = world.current !== hub.world || hubPositionJump(lastFeet.current, actor.feet);
    const onBench = !!actor.bench && !passenger && !transitionFocus;
    const still = usePreferencesStore.getState().reducedMotion || systemMotion?.matches;
    // Mirror the reversible bench playhead. Keep the sight line above the
    // backrest throughout the turn, including when standing up midway.
    seated.current = jump || passenger || transitionFocus || still ? Number(onBench)
      : advanceBusMotion(seated.current, onBench, delta * 1.5);
    const phase = seated.current, blend = phase * phase * (3 - 2 * phase);
    // Use the same arm on spawn, after a position jump and while following.
    // Keep the wider cabin framing while seated in a taxi or crossing a door.
    const cabin = passenger || transitionFocus;
    const radius = cabin ? 4.8 : 3.05 + .05 * blend;
    const rise = cabin ? 2 : 1.22 - .17 * blend;
    if (blend) focus.add(lookOffset.current.set(-Math.sin(heading) * setback * blend, 0,
      -Math.cos(heading) * setback * blend));
    if (jump) {
      setHubCameraYaw(heading);
      obstruction.current!.invalidate();
      world.current = hub.world;
      aim.current.copy(focus);
      eye.current.copy(aim.current).add(lookOffset.current.set(-Math.sin(heading) * radius, rise, -Math.cos(heading) * radius));
    }
    lastFeet.current = actor.feet;
    const steer = passenger || transitionFocus ? undefined : hubSteeringYaw(actor);
    const yaw = advanceHubCameraYaw(heading, delta, performance.now(), steer);
    // Match the displayed walker's positional blend. Filter the length of
    // the camera arm after obstructions, never its bearing. Blending two eye
    // positions would swing the camera through the hero on a sharp turn.
    const follow = passenger ? 1 : 1 - Math.exp(-delta * 16);
    const distance = eye.current.distanceTo(aim.current);
    aim.current.lerp(focus, follow);
    // Frame the lap and feet from the front quarter without steering the
    // player, changing walking controls or bypassing the wall probe.
    const bearing = yaw + blend * 2.53;
    const arm = lookOffset.current.set(-Math.sin(bearing) * radius, rise, -Math.cos(bearing) * radius);
    eye.current.copy(aim.current).addScaledVector(arm, Math.min(1, distance / arm.length()) * (1 - follow) + follow);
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
