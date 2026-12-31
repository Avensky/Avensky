import { passengerBus } from "../game/social/busSeat";
import { crewedKayak } from "../game/social/kayakSeat";
import {cameraGround} from '../utils/cameraGround';
import {useWorldStore} from '../store/world/worldStore';
import {useCombatStore} from "../combat/combatStore";
import {useUIStore} from "../store/menus/uiStore";
import {bindCameraDrag,canUseDrivingCamera} from "../utils/cameraDrag";
import {useNetworkStore} from "../store/session/networkStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { applyBrzFocus, closeBrzFocus, useBrzFocus } from "../vehicles/cockpit/brzFocus";
import { applyCameraFraming } from "./camera/cameraPlacement";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";
import { GarageChase } from "../utils/garageChase";
import { VehicleCameraFollower } from "../utils/cameraFollow";
import { brzDriverFrameX, starterDriverModel, translateSourceCamera, type CameraPoint } from "../utils/starterDriverCamera";
import { modelOffset } from "../vehicles/tools/roadLamps";
import { readDriverEye } from "../vehicles/drivers/driverEye";
import { recordAppliedPlayerCamera } from "../game/modes/tools/worldEntryReadiness";

type PlayerCameraControlsProps = {
  playerId: string;
  worldAligned?: boolean;
  offset?: [number, number, number];
  targetOffset?: [number, number, number];
  sourceModelOffset?: boolean;
  firstPerson?: boolean;
  positionSpeed?: number;
  targetSpeed?: number;
  enabled?: boolean;
  lookSensitivity?: number;
  returnSpeed?: number;
  maxYaw?: number;
  maxPitch?: number;
  roll?: number;
  frameX?: number;
  frameY?: number;
  onAdjustLook?: (yawDelta: number, pitchDelta: number) => void;
};

export function PlayerCameraControls({
  playerId,
  worldAligned = false,
  offset = [0, 2.2, -5.5],
  targetOffset = [0, 1, 5],
  sourceModelOffset = false,
  firstPerson = false,
  positionSpeed = 7,
  targetSpeed = 10,
  enabled = true,
  lookSensitivity = 0.004,
  returnSpeed = 3.5,
  maxYaw = Math.PI * 0.65,
  maxPitch = 0.45,
  roll = 0,
  frameX,
  frameY = 0,
  onAdjustLook,
}: PlayerCameraControlsProps) {
  const reducedMotion=usePreferencesStore(s=>s.reducedMotion);
  const recoil=useRef({shot:-1,kick:0});
  const sensitivity = usePreferencesStore((s) => s.cameraSensitivity);
  const { camera, gl, scene } = useThree();
  const chase = useRef<GarageChase | null>(null);
  if (chase.current === null) chase.current = new GarageChase();
  const { getInterpolated } = useVehiclePhysicsInterpolator(playerId);
  const follower = useRef<VehicleCameraFollower | null>(null);
  const modelTranslation = useRef(new Vector3());
  const sourcePosition = useRef<CameraPoint>([0, 0, 0]);
  const sourceTarget = useRef<CameraPoint>([0, 0, 0]);
  const lastUprightRotation = useRef<[number, number, number, number] | null>(null);
  if (follower.current === null) follower.current = new VehicleCameraFollower();
  const orbitYaw = useRef(0);
  const orbitPitch = useRef(0);
  const looking = useRef(false);

  useEffect(() => {
    follower.current!.reset();
    chase.current!.reset();
    lastUprightRotation.current = null;
  }, [playerId, enabled, camera]);
  useEffect(() => () => {
    if (camera instanceof PerspectiveCamera) applyCameraFraming(camera);
  }, [camera, enabled, firstPerson]);
  useEffect(() => {
    if (!enabled) return;
    const unbind=bindCameraDrag(gl.domElement,{
      canDrag:()=> {
        const ui = useUIStore.getState(), scope = useCombatStore.getState().scope;
        const network = useNetworkStore.getState();
        const ownsView = network.playerId === playerId || passengerBus(network)?.id === playerId ||
          crewedKayak(network.snapshot?.entities ?? [], network.playerId)?.id === playerId;
        return enabled && network.connected && ownsView && Boolean(network.getMe()) &&
          (canUseDrivingCamera(ui, scope) || Boolean(onAdjustLook && !scope &&
          ui.screen === "sandbox" && !ui.isModeLoading && ui.overlay === "cockpit" && ui.cockpitTab === "camera"));
      },
      onActiveChange:active=>{looking.current=active;},
      onDelta:(dx,dy)=>{
        if (firstPerson) closeBrzFocus();
        // Preserve precise short drags and the existing faster long-drag curve.
        const yawCurve = MathUtils.clamp(Math.abs(dx) / 30, 0, 1) ** 2;
        const pitchCurve = MathUtils.clamp(Math.abs(dy) / 30, 0, 1) ** 2;
        if (onAdjustLook) {
          onAdjustLook(MathUtils.radToDeg(-dx * sensitivity * MathUtils.lerp(lookSensitivity * .2, lookSensitivity * 1.75, yawCurve)),
            MathUtils.radToDeg(dy * sensitivity * MathUtils.lerp(lookSensitivity * .2, lookSensitivity * 1.35, pitchCurve)));
          return;
        }
        orbitYaw.current = MathUtils.clamp(
          orbitYaw.current -
            dx *
              sensitivity *
              MathUtils.lerp(
                lookSensitivity * 0.2,
                lookSensitivity * 1.75,
                yawCurve,
              ),
          -maxYaw,
          maxYaw,
        );
        orbitPitch.current = MathUtils.clamp(
          orbitPitch.current -
            dy *
              sensitivity *
              MathUtils.lerp(
                lookSensitivity * 0.2,
                lookSensitivity * 1.35,
                pitchCurve,
              ),
          -maxPitch,
          maxPitch,
        );
      },
    });
    return () => {
      unbind();
      orbitYaw.current = orbitPitch.current = 0;
    };
  }, [enabled, firstPerson, gl, playerId, sensitivity, lookSensitivity, maxYaw, maxPitch, onAdjustLook]);

  useFrame(({ clock }, delta) => {
    if (!enabled) return;
    const pose = getInterpolated(playerId);
    if (!pose) {
      follower.current!.reset();
      chase.current!.reset();
      lastUprightRotation.current = null;
      return;
    }
    // Keep the chase camera level through a wreck's rollover animation. The
    // vehicle still moves and sinks normally; only its camera frame is held.
    if (!pose.health?.defeated) lastUprightRotation.current = [...pose.rotation];
    const cameraPose = !firstPerson && pose.health?.defeated && lastUprightRotation.current
      ? { ...pose, rotation: lastUprightRotation.current }
      : pose;
    if (!looking.current && !(firstPerson && useBrzFocus.getState().target)) {
      const alpha =
        1 - Math.exp(-Math.max(0, returnSpeed) * Math.max(0, delta));
      orbitYaw.current = MathUtils.lerp(orbitYaw.current, 0, alpha);
      orbitPitch.current = MathUtils.lerp(orbitPitch.current, 0, alpha);
    }
    const driverEye = firstPerson && sourceModelOffset ? readDriverEye(playerId, cameraPose.vehicle_id) : undefined;
    if (sourceModelOffset) {
      // Keep the authored eye in the same GLB frame as the hero/car at every
      // displayed pose, including a late full-rig alignment report or tuning.
      modelOffset(cameraPose, modelTranslation.current);
      translateSourceCamera(offset, targetOffset, modelTranslation.current, sourcePosition.current, sourceTarget.current,
        driverEye);
    }
    follower.current!.update(
      cameraPose,
      sourceModelOffset ? sourcePosition.current : offset,
      sourceModelOffset ? sourceTarget.current : targetOffset,
      orbitYaw.current,
      orbitPitch.current,
      positionSpeed,
      targetSpeed,
      delta,
      worldAligned,
      firstPerson,
    );
    // Copy the shared displayed pose plus local view offsets. No extra world
    // lerp, velocity prediction, wheel compensation or raw-snapshot follow.
    camera.position.copy(follower.current!.position);
    const target=follower.current!.target;
    // The dead wreck remains a live Rapier body until recovery. Follow its
    // sinking pose underwater, instead of pinning the eye above the sea skin.
    const sinking=pose.health?.defeated && pose.health.last_damage_kind==='water';
    // The car's authoritative contacts place a driver eye. An X/Z terrain
    // guard can mistake a bridge above it for the floor and eject the camera
    // from its seat; only exterior views use that guard.
    if (!firstPerson && !sinking) {
      const ground=cameraGround(useWorldStore.getState().map,camera.position.x,camera.position.z,camera.position.y);
      camera.position.y=Math.max(camera.position.y,ground);
    }
    if (!firstPerson && !worldAligned && !pose.health?.defeated && useUIStore.getState().overlay !== "vehicle_select")
      chase.current!.constrain(scene, cameraPose.position, camera.position, target, delta);
    else chase.current!.reset();
    camera.lookAt(target);
    if (firstPerson && Number.isFinite(roll)) camera.rotateZ(MathUtils.degToRad(roll));
    if (camera instanceof PerspectiveCamera) {
      const factory = firstPerson && sourceModelOffset && starterDriverModel(cameraPose.vehicle_id) === "brz";
      const horizontal = factory ? brzDriverFrameX(camera.aspect, camera.fov) : frameX;
      applyCameraFraming(camera, firstPerson ? horizontal : 0, firstPerson ? frameY : 0);
    }
    const shell=useNetworkStore.getState().getMe()?.combat?.cannon_shot;
    if(shell!==undefined){if(recoil.current.shot>=0&&shell!==recoil.current.shot)recoil.current.kick=1;recoil.current.shot=shell;}
    recoil.current.kick=Math.max(0,recoil.current.kick-delta*4);
    if(!reducedMotion)camera.rotateX(recoil.current.kick*.035);
    // Native cockpit projection/mirrors run next, before Three's main render.
    // lookAt refreshes the old world matrix before changing the quaternion;
    // commit the final orientation here so hit targets use this same frame.
    camera.updateMatrixWorld(true);
    if (firstPerson && !gl.xr?.isPresenting && camera instanceof PerspectiveCamera && !onAdjustLook)
      applyBrzFocus(camera, playerId, delta, reducedMotion);
    recordAppliedPlayerCamera(camera, clock.elapsedTime, playerId, cameraPose.vehicle_id,
      firstPerson ? "FIRST_PERSON" : worldAligned ? "BIRDS_EYE" : "DEFAULT",
      firstPerson && sourceModelOffset && Boolean(cameraPose.driver), driverEye);
  }, -1);
  return null;
}
