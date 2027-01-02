import { crewedKayak } from "../game/social/kayakSeat";
import { useShallow } from "zustand/react/shallow";
import { riderView } from "../game/social/busSeat";
import { busId } from "../net/busSnapshot";
import { busDriverSpot } from "../vehicles/bus/busLayout";
import { createBusPassengerView } from "../vehicles/bus/busPassengerView";
import { kayakSeatEye } from "../vehicles/boatPropulsion";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import {cameraGround,cameraSeabed} from '../utils/cameraGround';
import {useWorldStore} from '../store/world/worldStore';
import {TankScopeRig} from '../combat/TankScope';
import {useCombatStore} from '../combat/combatStore';
import { useBuilderStore } from "../worldBuilder/state/builderStore";
import { useVehicleEditorStore } from "../worldBuilder/vehicleEditor/vehicleEditorStore";
import { VehicleCameraRig } from "../worldBuilder/vehicleEditor/VehicleCameraRig";
import { useSocialStore } from "../store/social/socialStore";
import { PerspectiveCamera, OrbitControls } from "@react-three/drei";
import { InspectionCameraControls } from "../components/InspectionCameraControls";
import { specialCameraPreset } from "../utils/drivingViews";
import { starterDriverCameraPreset } from "../utils/starterDriverCamera";
import { DriverWindshield } from "./DriverWindshield";
import { vehicleSystems } from "../vehicles/vehicleSystems";
import { stagingTestVehicle } from "../vehicles/stagingTestVehicles";
import { RotatingCamera } from "./RotatingCamera";
import { HubCamera } from "../game/hub/HubCamera";
import { useHubStore } from "../game/hub/hubStore";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { supra98DriverFov } from "../vehicles/tools/supra98Eye";
import { flushSync, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls as ThreeOrbitControls } from "three-stdlib";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useUIStore } from "../store/menus/uiStore";
import {snapshotEntity} from "../store/session/networkStore";
import { PlayerCameraControls } from "../components/PlayerCameraControls";
import { DRIVER_EYE_SOCKETS } from "../components/camera/driverCameraProfile";
import { adjustCameraLook, matchesCameraAdjustment, useCameraAdjustmentStore } from "../components/camera/cameraAdjustment";
import { normalizeCameraPlacement } from "../components/camera/cameraPlacement";
import { RecoveryCameraControls } from "../components/camera/RecoveryCameraControls";
import { hasRecoveryCamera, useRecoveryCameraStore, watchRecoveryCamera } from "../components/camera/recoveryCamera";
import {
  beginVehicleRenderFrame,
  releaseVehicleRenderFrameClock,
} from "../hooks/usePhysicsInterpolator";

type VehicleCameraPreset = {
  offset: [number, number, number];
  targetOffset: [number, number, number];
  positionSpeed: number;
  targetSpeed: number;
};

const DEFAULT_CAMERA_PRESET: VehicleCameraPreset = {
  offset: [0, 2.3, -5.8],
  targetOffset: [0, 1.1, 6.0],
  positionSpeed: 7,
  targetSpeed: 10,
};

const VEHICLE_CAMERA_PRESETS: Record<string, VehicleCameraPreset> = {
  'hawaii-rescue': {offset:[0,50,-200],targetOffset:[0,13,65],positionSpeed:2.5,targetSpeed:3.5},
  'louisiana': {offset:[0,68,-245],targetOffset:[0,20,82],positionSpeed:2.1,targetSpeed:3.0},
  ae86: {
    offset: [0, 2.2, -5.4],
    targetOffset: [0, 1.0, 5.5],
    positionSpeed: 7,
    targetSpeed: 10,
  },
  brz: {
    offset: [0, 2.25, -5.6],
    targetOffset: [0, 1.05, 5.8],
    positionSpeed: 7,
    targetSpeed: 10,
  },
  frs: {
    offset: [0, 2.25, -5.6],
    targetOffset: [0, 1.05, 5.8],
    positionSpeed: 7,
    targetSpeed: 10,
  },
  sierra: {offset:[0,3.15,-7.6],targetOffset:[0,1.25,7.2],positionSpeed:7,targetSpeed:10},
  fortuner: {offset:[0,2.9,-6.8],targetOffset:[0,1.1,6.5],positionSpeed:7,targetSpeed:10},
  landcruiser: {offset:[0,3.0,-6.9],targetOffset:[0,1.12,6.55],positionSpeed:7,targetSpeed:10},
  mini: {offset:[0,2.15,-5.0], targetOffset:[0,.95,5.5], positionSpeed:7, targetSpeed:10},
  cx30: {
    offset:[0,2.55,-6.0],targetOffset:[0,1.05,6.0],positionSpeed:7,targetSpeed:10,
  },
  camaro: {
    offset: [0, 2.6, -6.4],
    targetOffset: [0, 1.2, 6.5],
    positionSpeed: 7,
    targetSpeed: 10,
  },
  supra: {
    offset: [0, 2.25, -5.7],
    targetOffset: [0, 1.05, 6.0],
    positionSpeed: 7,
    targetSpeed: 10,
  },
  tank: {
    offset: [0, 5.0, -11.0],
    targetOffset: [0, 2.0, 8.0],
    positionSpeed: 5,
    targetSpeed: 7,
  },
};

function normalizeVehicleId(vehicleId?: string | null) {
  return vehicleId?.trim().toLowerCase().replaceAll("_", "-") ?? "";
}

function cameraPresetForVehicle(
  vehicleId?: string | null,
): VehicleCameraPreset {
  const testVehicle = stagingTestVehicle(vehicleId);
  if (testVehicle) {
    const [, height, length] = testVehicle.dimensions;
    if (testVehicle.motion === "drone") return {
      ...DEFAULT_CAMERA_PRESET,
      offset: [0, 1.35, -length * 2.8],
      targetOffset: [0, height * .4, length * .45],
    };
    return {
      ...DEFAULT_CAMERA_PRESET,
      offset: [0, Math.max(2.8, height * 1.15), -Math.max(6.5, length * .78 + 2.0)],
      targetOffset: [0, height * .25, Math.min(length * .2, 2.2)],
    };
  }

  const id = normalizeVehicleId(vehicleId);

  if (id === "toyota-ae86") return VEHICLE_CAMERA_PRESETS.ae86;
  if (
    [
      "subaru-brz",
      "fr-s",
      "scion-frs",
      "scion-fr-s",
      "gt86",
      "toyota-gt86",
    ].includes(id)
  ) {
    return VEHICLE_CAMERA_PRESETS.brz;
  }
  if (id === "camaro-2017") return VEHICLE_CAMERA_PRESETS.camaro;
  if (
    ["supra-2020", "gr-supra", "toyota-supra", "a90", "toyota-a90"].includes(id)
  ) {
    return VEHICLE_CAMERA_PRESETS.supra;
  }

  return VEHICLE_CAMERA_PRESETS[id] ?? DEFAULT_CAMERA_PRESET;
}

/** Bring the normal road chase in while keeping the rear corners in frame
 * at narrow FOVs and in portrait. The recovery orbit keeps its wide preset. */
function roadChase(vehicle: string | null, halfWidth: number, rear: number, aspect: number, fov: number): VehicleCameraPreset {
  const preset = cameraPresetForVehicle(vehicle);
  if (!vehicle || vehicleSystems(vehicle) !== "road" || !(aspect > 0)) return preset;
  const model = stagingTestVehicle(vehicle);
  if (model && model.motion !== "ground") return preset;
  const [width, height, length] = model?.dimensions ?? [0, 0, 0];
  const rise = preset.offset[1] * .84;
  const pitch = .28;
  const halfView = Math.tan(fov * Math.PI / 360);
  // Leave room below the chassis origin for the tyres and outside it for
  // mirrors. Use the larger of the live collider and the fitted body.
  const sideGap = (Math.max(halfWidth, width / 2) + .08) / (.88 * aspect * halfView);
  const groundGap = (rise + Math.max(.65, .32 * height)) / Math.tan(pitch + Math.atan(.9 * halfView));
  const distance = Math.max(-preset.offset[2] * .8, Math.max(rear, length / 2) + Math.max(sideGap, groundGap));
  return { ...preset, offset: [0, rise, -distance], targetOffset: [0, rise - distance * Math.tan(pitch), 0] };
}

export default function Cameras() {
  const scope=useCombatStore(s=>s.scope&&s.enabled);
  const fov = usePreferencesStore((s) => s.fov);
  const aspect = useThree(s => s.size.width / s.size.height);
  const reducedMotion = usePreferencesStore((s) => s.reducedMotion);
  const overlay = useUIStore((s) => s.overlay);
  const screen = useUIStore((state) => state.screen);
  const camMode = useGameStore((state) => state.camera);
  const recoverySession = useRecoveryCameraStore(state => state.session);
  const recoverySinking = useRecoveryCameraStore(state => state.sinking);
  const recovering = Boolean(recoverySession) && hasRecoveryCamera();
  useLayoutEffect(() => watchRecoveryCamera(flushSync), []);
  const editor = useGameStore((state) => state.editor);
  const playerId = useConnectionView(state => state.playerId);
  const playerWorld = useConnectionView(state => state.room_id);
  const walking = useHubStore(state => Boolean(playerId && state.actors[playerId]));
  const crewHelm = useMotionView(state => crewedKayak(state.snapshot?.entities ?? [], state.playerId)?.id);
  const ride = useMotionView(useShallow(riderView));
  const cameraPlayer = ride?.driver ?? crewHelm ?? playerId;
  const aboard = !!ride;
  useLayoutEffect(() => {
    if (!aboard) return;
    const { camera, setCamera } = useGameStore.getState();
    setCamera("FIRST_PERSON");
    return () => setCamera(camera);
  }, [aboard]);
  const [playerVehicleId, halfWidth, rear] = useMotionView(useShallow(state => {
    const car = snapshotEntity(state.snapshot, cameraPlayer), body = car?.collider;
    return [car?.vehicle_id ?? null, body ? body.chassis_half_extents[0] + Math.abs(body.chassis_offset[0]) : .93,
      body ? body.chassis_half_extents[2] - body.chassis_offset[2] : 2.2] as const;
  }));
  const snapshotSinking = useMotionView(state=>{
    const health=snapshotEntity(state.snapshot,state.playerId)?.health;
    return health?.defeated===true && health.last_damage_kind==='water';
  });
  const sinkingWreck = recovering ? recoverySinking : snapshotSinking;
  const playerCameraPreset =
    camMode === "FIRST_PERSON" || camMode === "BIRDS_EYE"
      ? specialCameraPreset(camMode, playerVehicleId)
      : { ...(camMode === "DEFAULT" && !crewHelm && !ride
        ? roadChase(playerVehicleId, halfWidth, rear, aspect, fov)
        : cameraPresetForVehicle(playerVehicleId)), worldAligned: false };
  const workspace = useBuilderStore(s => s.workspace);
  const cameraView = useVehicleEditorStore(s => s.view);
  const savedProfile = useVehicleEditorStore(s => s.cameras[playerVehicleId ?? ""]);
  const adjustmentSession = useCameraAdjustmentStore(s => s.session);
  const adjustment = matchesCameraAdjustment(adjustmentSession) ? adjustmentSession : null;
  const rawProfile = ride || crewHelm ? undefined : adjustment?.draft ?? savedProfile;
  const profile = rawProfile ? normalizeCameraPlacement(rawProfile) : undefined;
  const cameraInspect = adjustment?.mode === "orbit";
  const starter = starterDriverCameraPreset(camMode, playerVehicleId, Boolean(profile));
  if (starter) {
    playerCameraPreset.offset = starter.offset;
    playerCameraPreset.targetOffset = starter.targetOffset;
  }
  const editorSession = useSocialStore(s => s.view?.alpha?.active?.mode === "editor");
  const cameraEditing = editorSession && workspace === "vehicle" && overlay === "world_builder";
  const expectedMode = cameraView === "bird" ? "BIRDS_EYE" : "FIRST_PERSON";
  // Menus own input, not the moving camera attachment. Retain the editor rig's
  // exact profile beneath them instead of handing off to a different default.
  const rigActive = !crewHelm && !recovering && !adjustment && editorSession && overlay !== "vehicle_select" &&
    (overlay !== "world_builder" || cameraEditing) && cameraView !== "chase" && camMode === expectedMode;
  const busOrigin = playerVehicleId === busId ? stagingTestVehicle(busId)?.originY : undefined;
  const passenger = useMemo(() => createBusPassengerView(), []);
  useLayoutEffect(() => passenger.clear, [passenger, aboard]);
  useFrame(({ clock }, delta) => {
    if (ride && busOrigin != null) passenger.update(clock, playerId, playerWorld, ride, busOrigin, delta, reducedMotion);
  }, -15);
  const socket = busOrigin != null ? [busDriverSpot.eye[0], busDriverSpot.eye[1] - busOrigin, busDriverSpot.eye[2]] as const :
    kayakSeatEye(playerVehicleId ?? "", crewHelm ? 1 : 0) ?? DRIVER_EYE_SOCKETS[playerVehicleId ?? ""];
  if (ride && busOrigin != null && camMode === "FIRST_PERSON") {
    playerCameraPreset.offset = passenger.offset;
    playerCameraPreset.targetOffset = passenger.targetOffset;
  } else if (!profile && socket && camMode === "FIRST_PERSON") {
    playerCameraPreset.offset = [...socket];
    playerCameraPreset.targetOffset = [socket[0], socket[1], socket[2] + 20];
  }
  if (profile && camMode === "FIRST_PERSON") {
    const yaw = profile.yaw * Math.PI / 180, pitch = profile.pitch * Math.PI / 180;
    playerCameraPreset.offset = [profile.x, profile.y, profile.z];
    playerCameraPreset.targetOffset = [profile.x + Math.sin(yaw)*Math.cos(pitch)*20,
      profile.y + Math.sin(pitch)*20, profile.z + Math.cos(yaw)*Math.cos(pitch)*20];
  }
  const controlsRef = useRef<ThreeOrbitControls | null>(null);
  const walkingActive = !ride && !crewHelm && walking && Boolean(playerId) && screen === "sandbox" && !editor;
  const scopeActive = !ride && !crewHelm && !recovering && scope && screen === "sandbox" && overlay === null && Boolean(playerVehicleId);
  const inspectionActive = !recovering && (cameraInspect || (editor && screen === "sandbox" && !cameraEditing && overlay !== "vehicle_select"));
  const inDriverSeat = !recovering && camMode === "FIRST_PERSON" && !walkingActive && !scopeActive && !inspectionActive &&
    overlay !== "vehicle_select" && (!editor || rigActive);
  // Run before body (-20), seated pose (-10) and camera (-1). Keep the clock alive in
  // editor mode too. Negative priority retains automatic R3F rendering.
  useFrame(() => beginVehicleRenderFrame(), -100);
  useEffect(() => releaseVehicleRenderFrameClock, []);
  // Run after chase, scope, orbit and the vehicle camera rig place their eye.
  useFrame(({camera}) => {
    // A seated camera follows the displayed chassis, including beneath an
    // elevated deck. The exterior floor guard must not move it out of the car.
    if (screen !== 'sandbox' || inDriverSeat) return;
    const p=camera.position;
    const map=useWorldStore.getState().map;
    p.y=Math.max(p.y,sinkingWreck?cameraSeabed(map):cameraGround(map,p.x,p.z,p.y));
  }, -.01);

  if (walkingActive) return <>
    <PerspectiveCamera makeDefault fov={fov} near={.05} />
    <HubCamera player={playerId} />
  </>;
  if(scopeActive)return <TankScopeRig playerId={playerId}/>;

  if (inspectionActive) {
    return (
      <>
        <PerspectiveCamera makeDefault fov={profile && (camMode === "FIRST_PERSON" || rigActive) ? profile.fov : fov} near={0.05} />
        <InspectionCameraControls
          playerId={playerId}
          enabled={overlay === null || cameraInspect}
        />
        {cameraInspect && <VehicleCameraRig playerId={playerId} vehicleId={playerVehicleId ?? ""}
          enabled={false} reducedMotion={reducedMotion} showMarker profileOverride={profile} />}
      </>
    );
  }

  const drivingFov = inDriverSeat && !profile && !rigActive && playerVehicleId === "stage-supra-1998"
    ? supra98DriverFov(aspect, fov) : fov;
  const isGallery =
    camMode === "GALLERY" &&
    (screen === "sandbox_setup");

  const isChanging = screen === "sandbox" && overlay === "vehicle_select";
  // World simulation continues beneath menus. Keep following the car;
  // canUseDrivingCamera separately prevents menu input from turning it.
  const isDriving =
    screen === "sandbox" &&
    !editor &&
    (camMode === "DEFAULT" ||
      camMode === "FIRST_PERSON" ||
      camMode === "BIRDS_EYE");
  return (
    <>
      <PerspectiveCamera
        makeDefault
        fov={profile && (camMode === "FIRST_PERSON" || rigActive) ? profile.fov : drivingFov}
        near={0.05}
        position={[0, 7, 12]}
      />
      {/* Each view/vehicle starts at its own anchor instead of easing from the previous seat. */}
      <PlayerCameraControls
        key={`${cameraPlayer}:${playerVehicleId}:${isChanging ? "vehicle_select" : camMode}`}
        firstPerson={inDriverSeat}
        worldAligned={playerCameraPreset.worldAligned}
        maxYaw={camMode === "BIRDS_EYE" ? 0 : Math.PI * 0.65}
        maxPitch={camMode === "BIRDS_EYE" ? 0 : 0.45}
        playerId={cameraPlayer}
        enabled={(isChanging || isDriving) && !rigActive && !recovering}
        offset={isChanging ? [7, 3.5, -8] : playerCameraPreset.offset}
        targetOffset={isChanging ? [0, .5, 0] : playerCameraPreset.targetOffset}
        sourceModelOffset={Boolean(starter) && !isChanging}
        positionSpeed={playerCameraPreset.positionSpeed}
        targetSpeed={playerCameraPreset.targetSpeed}
        roll={profile?.roll}
        frameX={profile?.frameX}
        frameY={profile?.frameY}
        onAdjustLook={adjustment?.mode === "seat" ? adjustCameraLook : undefined}
      />
      {recovering && recoverySession && <RecoveryCameraControls
        key={`recovery:${recoverySession.world}:${recoverySession.playerId}:${recoverySession.vehicleId}`}
        playerId={recoverySession.playerId} offset={cameraPresetForVehicle(recoverySession.vehicleId).offset} />}
      {isDriving && !ride && playerId && playerVehicleId &&
        vehicleSystems(playerVehicleId) === "road" &&
        <DriverWindshield key={`${playerWorld}:${playerId}:${playerVehicleId}`} player={playerId} visible={inDriverSeat && !reducedMotion} />}
      <VehicleCameraRig playerId={playerId} vehicleId={playerVehicleId ?? ""} enabled={rigActive} reducedMotion={reducedMotion} showMarker={cameraEditing && (cameraView === "chase" || cameraView === "bird")} />
      <OrbitControls
        ref={controlsRef}
        makeDefault={!recovering}
        enabled={isGallery}
        maxPolarAngle={Math.PI / 2 - 0.05}
        minPolarAngle={0}
        enableZoom
        minDistance={3}
        maxDistance={13}
      />
      {isGallery && !reducedMotion && (
        <RotatingCamera
          orbitRef={controlsRef}
          radius={4.5}
          speed={0.2}
          height={2.2}
          resumeDuration={5}
        />
      )}
    </>
  );
}
