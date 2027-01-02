import { hasBayVehicle } from "./bayVehicle";
import { usePageVisible } from "./pageVisibility";
import { GARAGE_PARKING } from "./garageServiceLayout";
import { detailZoom, rimInspectionNear, type vehicleDetailViews } from "./vehicleDetailViews";
import { PORTRAIT_FOV, wardrobeEyeLine, wardrobePortraitDistance } from "./portraitFraming";
import { blendGarageOrbit, orbitGarageCamera } from "./garageOrbitAngles";
import { inspectionNear, vehicleEye, vehicleEyeCeiling, vehicleAimHeight, vehicleOpening, bayFrame, copyGarageView, showroomZoom } from "./workshopFraming";
import { useUIStore, type MenuScreen } from "../../store/menus/uiStore";
import { Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MathUtils, Matrix4, Quaternion, Spherical, Vector2, Vector3, type Group, type Object3D, type PerspectiveCamera as ThreePerspectiveCamera } from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { Html, PerspectiveCamera } from "@react-three/drei";

import { useSelectionStore } from "../../store/selection/selectionStore";
import type { VehiclePreviewDriverFit } from "./VehiclePreviewModel";
import { GarageFleetPreview } from "./GarageFleetPreview";
import { GarageDriver } from "../characters/GarageDriver";
import { GarageDeviceCue } from "../characters/garageDeviceCue";
import { GarageDeviceActor } from "./GarageDeviceActor";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { StagedVehiclePreviewModel } from "./StagedVehiclePreviewModel";
import { GarageEnvironment, VehiclePlatform } from "./GarageEnvironment";
import { PreviewTurntable } from "./PreviewTurntable";
import { DEFAULT_PREVIEW_PLATFORM } from "./previewPlacement";
import { useSocialStore } from "../../store/social/socialStore";
import { usePlayerCharacter } from "../characters/localOutfits";
import { blendCharacterCamera, clothingFrame, orientFittingCameraOffset, resetInspectionOrbit } from "../characters/clothingFraming";
import { createGarageOrbitIdle } from "./garageOrbitIdle";
import { FITTING_BODY_DIRECTION, fullBodyZoom, type FittingBodyFrame } from "../characters/fullBodyFraming";
import { createFittingActorTransform } from "../characters/fittingStage";
import { FittingCameraOrbit } from "../characters/FittingCameraOrbit";
import { useFittingTurnStore } from "../characters/fittingControlsStore";
import { FittingMirrorDisplay } from "../characters/FittingMirrorDisplay";
import { GARAGE_LEAN_ID } from "../characters/garageLean";
import { isMirrorMakeupEmote } from "../characters/mirrorCheck";
import type { CharacterChoice } from "../characters/characterCatalog";
import { CHARACTER_ZOOM_MAX, CHARACTER_ZOOM_MIN, failCockpitPreview, useCharacterPreviewStore } from "../characters/characterPreviewStore";
import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { connectVehicleZoom, PREVIEW_ZOOM_LEVELS, usePreviewZoom } from "./previewZoomStore";
import { PreviewLoadingStatus } from "./PreviewLoadingSeal";
import { isCompactPreview } from "./previewBudget";
import { garageCamera, useGarageDrive } from "./garageDriveStore";
import { GARAGE_STATIONS } from "./garageStations";
import { useVehicleStudioStore } from "../heroes/vehicleStudioStore";
import { settleFleetPreview, useVehicleBrowsePreview } from "./vehicleBrowsePreviewStore";
import { GaragePanelTarget, garageDoorForEmote, garagePanelForEmote } from "../characters/garageInteractions";

const bayCenter = new Vector3(...GARAGE_PARKING.position);
const DRIVER_STAGE_CAMERA: [number, number, number] = [2.8, 2.5, 5.8];
const STANDARD_STAGE_CAMERA: [number, number, number] = [0, 3.2, 7.25];
const FITTING_ACTOR_TRANSFORM = createFittingActorTransform();
const motionQuery = "(prefers-reduced-motion: reduce)";
const systemReducedMotion = () => window.matchMedia?.(motionQuery).matches ?? false;
function subscribeMotion(listener: () => void) {
  const media = window.matchMedia?.(motionQuery);
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}

function MissingVehicle({ model, onSettled, cockpit, visible }: { model: string; onSettled: (model: string) => void; cockpit: boolean; visible: boolean }) {
  useLayoutEffect(() => onSettled(model), [model, onSettled]);
  useLayoutEffect(() => {
    if (cockpit) failCockpitPreview("The selected vehicle model is unavailable.");
  }, [cockpit]);
  return visible ? <Html center>
    <p className="rounded bg-slate-950 p-3 text-sm text-amber-200">
      Vehicle model unavailable. Check Git LFS assets or select another vehicle.
    </p>
  </Html> : null;
}

function findPreviewAnchor(cache: Map<string, Object3D>, root: Object3D | null, name: string) {
  if (!root) return;
  const saved = cache.get(name);
  for (let node: Object3D | null | undefined = saved; node; node = node.parent) {
    if (node === root) return saved;
  }
  const anchor = root.getObjectByName(name);
  if (anchor) cache.set(name, anchor);
  return anchor;
}

function createPreviewAim() {
  return {
    position: new Vector3(), target: new Vector3(), offset: new Vector3(), scale: new Vector3(),
    pivot: new Vector3(), eye: new Vector3(), nextEye: new Vector3(),
    anchorRotation: new Quaternion(), orbit: new Quaternion(), swing: new Quaternion(), lookAt: new Matrix4(),
    portraitAnchor: undefined as Object3D | undefined, eyeToWaist: .49,
    itemKey: "", itemCenter: new Vector3(), itemDistance: 1,
    anchors: new Map<string, Object3D>(), cameraMin: new Vector3(), cameraMax: new Vector3(),
    renderedVehicle: undefined as string | undefined, renderedView: "", drivingSetShot: undefined as string | undefined, inStation: false, held: false,
    renderedInspectionRevision: null as number | null,
    heldPosition: new Vector3(), heldTarget: new Vector3(), heldOffset: new Vector2(), heldFov: 0, heldNear: 0,
    initializedCamera: null as ThreePerspectiveCamera | null,
  };
}

export function VehiclePreview({
  previewScreen, reviewModel,
  heroLayout = false,
  awaitingHero = false,
  characterDraft = null,
  wardrobeOpen = false,
  characterOnly = false,
  fittingRoom = false,
  stationary = false,
  onRoomReadyChange,
}: { reviewModel?: string; previewScreen?: MenuScreen; heroLayout?: boolean; awaitingHero?: boolean; characterDraft?: CharacterChoice | null; wardrobeOpen?: boolean; characterOnly?: boolean; fittingRoom?: boolean; stationary?: boolean; onRoomReadyChange?: (ready: boolean) => void } = {}) {
  const screen = useUIStore(s => previewScreen ?? s.screen);
  const preferenceReducedMotion = usePreferencesStore(s => s.reducedMotion);
  const systemMotion = useSyncExternalStore(subscribeMotion, systemReducedMotion, () => false);
  const reducedMotion = preferenceReducedMotion || systemMotion;
  const picked = useAlphaStore(s => screen === "heroes" ? s.previewHero : s.hero);
  const mode = useAlphaStore(s => s.mode);
  const favorite = useSelectionStore(s => s.getSelectedVehicle().id);
  const workshop = screen === "heroes";
  const garageTab = useVehicleStudioStore(s => s.activeTab);
  const detailedVehicle = useVehicleStudioStore(s => s.availableVehicle);
  const browseVehicle = useVehicleBrowsePreview(s => s.visibleVehicle);
  const garageOpen = workshop && garageTab !== null;
  const fleetVehicle = useVehicleBrowsePreview(s => workshop && !wardrobeOpen && !garageOpen ? s.fleetVehicle : null);
  const fleetPhase = useVehicleBrowsePreview(s => fleetVehicle ? s.fleetPhase : "card");
  const browsing = workshop && !wardrobeOpen && !garageOpen;
  const catalogLeft = useVehicleBrowsePreview(s=>s.catalogLeft && !s.customizing);
  const fullInspection = useVehicleBrowsePreview(s => browsing && s.inspecting && !s.customizing);
  const customizing = useVehicleBrowsePreview(s => browsing && s.customizing);
  const inspectionView = useVehicleBrowsePreview(s=>fullInspection ? s.inspectionView : "Exterior");
  const garageView = useGarageDrive(s => garageOpen && !wardrobeOpen ? garageCamera(s) : "Showroom");
  const detail = useVehicleStudioStore(s => garageOpen && !wardrobeOpen && garageView === "Showroom" ? s.detail : null);
  const garageStation = useGarageDrive(s => garageOpen && s.stage !== "idle");
  const stationActive = garageStation && !wardrobeOpen;
  const panelsHidden = useGarageDrive(s => workshop && s.panelsHidden);
  const zoom = usePreviewZoom(s => !wardrobeOpen && (workshop || screen === "hero_select") ? PREVIEW_ZOOM_LEVELS[s.level] : 1);
  const sandboxPicker = screen === "hero_select" && mode === "sandbox";
  const driverStage = workshop || ["mode_select", "hero_select", "queue", "sandbox_setup"].includes(screen);
  const equipped = usePlayerCharacter();
  const savedHero = useSocialStore(s => workshop ? s.view?.profile.progression?.default_hero : undefined);
  const equippedDriver = driverStage ? equipped : null;
  const [parkedDriver, setParkedDriver] = useState(equippedDriver);
  if (!wardrobeOpen && !garageStation && parkedDriver !== equippedDriver) setParkedDriver(equippedDriver);
  const garageDriver = wardrobeOpen || garageStation ? parkedDriver : equippedDriver;
  const driver = wardrobeOpen ? characterDraft ?? equippedDriver : equippedDriver;
  const selected = HEROES.find(hero => hero.id === (picked ?? savedHero))?.vehicle;
  const vehicleEmotes = wardrobeOpen && !characterOnly;
  const insideCar = useCharacterPreviewStore(s => vehicleEmotes && s.insideCar);
  const panelEmote = useCharacterPreviewStore(s => vehicleEmotes ? s.emote?.id : undefined);
  const fittingToCar = useCharacterPreviewStore(s => vehicleEmotes && (s.emote?.id === GARAGE_LEAN_ID || isMirrorMakeupEmote(s.emote?.id)));
  const vehicleId = awaitingHero ? selected ?? (driverStage ? favorite : undefined) : favorite;
  const pageVisible = usePageVisible();
  const covered = useUIStore(s => workshop && (!!s.overlay || s.isModeLoading));
  const stageVisible = stationActive || (pageVisible && !covered);
  // Focus, filters and pagination change the card only. Back may keep a
  // painted inspection of this same car, never start one for the next card.
  const requested = !browsing || fullInspection || (vehicleId != null &&
    (reviewModel === vehicleId || detailedVehicle === vehicleId || hasBayVehicle(vehicleId)));
  const showModel = stageVisible && !characterOnly && !fleetVehicle && requested;
  const deferredVehicle = useDeferredValue(showModel ? vehicleId : undefined);
  const displayedVehicleId = showModel ? (workshop ? vehicleId : deferredVehicle) : undefined;
  const [detailSession] = useState(() => new Set<string>());
  const lastVehicle = useRef(vehicleId);
  useLayoutEffect(() => {
    if (lastVehicle.current !== vehicleId) {
      lastVehicle.current = vehicleId;
      if (workshop) useGarageDrive.getState().leaveVehicle();
    }
  }, [vehicleId, workshop]);
  useLayoutEffect(() => {
    if (workshop) return () => useGarageDrive.getState().reset();
  }, [workshop]);
  useLayoutEffect(() => {
    if (!vehicleEmotes) return;
    useCharacterPreviewStore.setState({ cockpitVehicle: vehicleId ?? null });
    return () => useCharacterPreviewStore.setState({ cockpitVehicle: null });
  }, [vehicleEmotes, vehicleId]);
  const closeShot = insideCar || garageView === "Cockpit" || garageView === "Dashboard";
  const near = garageView === "Dashboard" ? .01 : closeShot ? (vehicleId && GARAGE_STATIONS[vehicleId].kind === "bridge" ? .003 : .04) : .1;
  const [vehicleResult, setVehicleResult] = useState<{ id: string; available: boolean }>();
  const settledVehicle = vehicleResult?.id;
  const vehicleReady = useCallback((id: string) => setVehicleResult({ id, available: true }), []);
  const vehicleMissing = useCallback((id: string) => setVehicleResult({ id, available: false }), []);
  const hasStageVehicle = Boolean(vehicleId && (!workshop || browseVehicle === vehicleId || detailedVehicle === vehicleId));
  // A failed detail request does not invalidate the painted exterior retained
  // beneath it. Keep its turntable and framing ready when returning to browse.
  const stageReady = stageVisible && !characterOnly && (fleetVehicle ? fleetPhase === "ready" : Boolean(hasStageVehicle && vehicleId === settledVehicle
    && (vehicleResult?.available || (workshop && browseVehicle === vehicleId))));
  const showPlatform = stageReady && !characterOnly;
  const [roomReady, setRoomReady] = useState(false);
  useEffect(() => () => onRoomReadyChange?.(false), [onRoomReadyChange]);
  const roomSettled = useCallback(() => {
    setRoomReady(true);
    onRoomReadyChange?.(true);
  }, [onRoomReadyChange]);
  const waitingForCar = Boolean(showModel && vehicleId && vehicleId !== settledVehicle);
  const waitingForDetails = workshop && (garageOpen || vehicleEmotes) && vehicleId && detailedVehicle !== vehicleId
    && !(vehicleResult?.id === vehicleId && !vehicleResult.available);
  const loadLabel = waitingForCar && !characterOnly ? "Summoning vehicle"
    : waitingForDetails && !characterOnly ? "Preparing vehicle details" : !roomReady ? "Preparing garage" : null;
  const { width, height } = useThree(s => s.size);
  const compact = isCompactPreview(width);
  const requestFrame = useThree(s => s.invalidate);
  const cameraRef = useRef<ThreePerspectiveCamera>(null);
  // Drei adopts the inspection camera after mounting. Keep the outgoing room camera for the return trip.
  const getCanvas = useThree(s => s.get);
  const [mountedCamera] = useState(() => getCanvas?.().camera as ThreePerspectiveCamera | undefined);
  const roomCamera = workshop && mountedCamera?.userData.hasGarageFrame ? mountedCamera : null;
  useLayoutEffect(() => {
    const inspector = cameraRef.current;
    if (!inspector || !roomCamera || inspector === roomCamera) return;
    copyGarageView(roomCamera, inspector);
    return () => {
      copyGarageView(inspector, roomCamera);
      roomCamera.userData.returnedFromWorkshop = true;
    };
  }, [roomCamera]);
  const characterActor = useRef<Group>(null);
  const motion = useRef<Group>(null);
  const cameraAim = useRef<ReturnType<typeof createPreviewAim>>(null);
  const fittingOrbit = useRef<{ yaw: number; pitch: number; sphere: Spherical }>(null);
  if (cameraAim.current === null) cameraAim.current = createPreviewAim();
  if (fittingOrbit.current === null) fittingOrbit.current = { yaw: 0, pitch: 0, sphere: new Spherical() };
  const exteriorInspection = workshop && !wardrobeOpen && !stationActive && garageView === "Showroom";
  const surface = useThree(s => s.events.connected);
  useEffect(() => {
    if (stageVisible && surface && exteriorInspection && !panelsHidden && stageReady) return connectVehicleZoom(surface);
  }, [stageVisible, surface, exteriorInspection, panelsHidden, stageReady]);
  const detailActive = Boolean(detail && exteriorInspection && stageReady && detailedVehicle === vehicleId);
  const fittingOrbitEnabled = stageVisible && (wardrobeOpen && !insideCar || exteriorInspection && stageReady && inspectionView==="Exterior");
  const orbitIdle = useRef<ReturnType<typeof createGarageOrbitIdle> | null>(null);
  const orbitBy = useCallback((yaw: number, pitch: number) => {
    const rotation = fittingOrbit.current!;
    rotation.yaw += yaw;
    rotation.pitch += pitch;
    cameraAim.current!.held = false;
    requestFrame();
  }, [requestFrame]);

  useLayoutEffect(() => {
    if (!fittingOrbitEnabled) return;
    const idle = createGarageOrbitIdle(() => {
      const rotation = fittingOrbit.current!;
      rotation.yaw = rotation.pitch = 0;
      requestFrame();
    });
    orbitIdle.current = idle;
    const unsubscribe = wardrobeOpen && useFittingTurnStore.subscribe((state, previous) => {
      if (state.garageYaw === previous.garageYaw) return;
      // Move the room in the indicated direction, as if dragging the backdrop.
      orbitBy(previous.garageYaw - state.garageYaw, 0);
      idle.arm();
    });
    return () => {
      if (unsubscribe) unsubscribe();
      idle.cancel();
      orbitIdle.current = null;
    };
  }, [fittingOrbitEnabled, wardrobeOpen, orbitBy, requestFrame]);
  useLayoutEffect(() => { if (fullInspection || garageOpen) orbitIdle.current?.cancel(); }, [fullInspection, garageOpen]);
  useLayoutEffect(() => {
    if (!garageOpen || !detailActive) return;
    const orbit = fittingOrbit.current!;
    orbit.yaw = orbit.pitch = 0;
    cameraAim.current!.held = false;
    requestFrame();
  }, [detail, detailActive, garageOpen, requestFrame]);
  useLayoutEffect(() => {
    if (!workshop || wardrobeOpen || !stageReady) return;
    return useVehicleBrowsePreview.subscribe((state, previous) => {
      if (state.resetView === previous.resetView) return;
      const orbit = fittingOrbit.current!;
      orbit.yaw = orbit.pitch = 0;
      cameraAim.current!.held = false;
      requestFrame();
    });
  }, [workshop, wardrobeOpen, stageReady, requestFrame]);
  const finishOrbit = useCallback(() => {
    if (wardrobeOpen) orbitIdle.current?.arm();
  }, [wardrobeOpen]);
  const orbitCamera = (x: number, y: number) => {
    const sensitivity = usePreferencesStore.getState().cameraSensitivity * .006;
    orbitBy(-x * sensitivity, -y * sensitivity);
  };
  const [turntable, setTurntable] = useState<Group | null>(null);
  const [currentDriverFit, setCurrentDriverFit] = useState<VehiclePreviewDriverFit>();
  const [parkedDriverFit, setParkedDriverFit] = useState<VehiclePreviewDriverFit>();
  const reportDriverFit = useCallback((fit: VehiclePreviewDriverFit) => {
    setCurrentDriverFit(fit);
    setParkedDriverFit(previous => previous && previous.model !== fit.model ? previous : fit);
  }, []);
  const vehicleFit = currentDriverFit?.model === vehicleId ? currentDriverFit : undefined;
  const garageDriverPose = garageStation && vehicleFit ? vehicleFit : parkedDriverFit;
  const emotePose = vehicleFit && (insideCar || fittingToCar || vehicleFit.clearance) ? vehicleFit : parkedDriverFit;
  // The fleet device is a camera/UI handoff, not a character visibility toggle.
  // Only an actual boarding or wardrobe session needs the vehicle-relative rig.
  const [wardrobeDeviceIntro, setWardrobeDeviceIntro] = useState(workshop && wardrobeOpen && fittingRoom);
  const wardrobeDeviceEligible = useCharacterPreviewStore(s => !s.insideCar && !s.emote && !s.playbackPaused && s.camera === "Full body");
  const wardrobeIntro = wardrobeDeviceIntro && wardrobeOpen && fittingRoom && characterOnly && wardrobeDeviceEligible;
  // The intro is one-shot. Cancel before rendering a different outfit
  // or pose, while allowing the initial character to finish loading.
  const [introDraft, setIntroDraft] = useState(characterDraft);
  if (wardrobeDeviceIntro) {
    if (!wardrobeIntro || (introDraft && introDraft !== characterDraft)) {
      setWardrobeDeviceIntro(false);
    } else if (!introDraft && characterDraft) {
      setIntroDraft(characterDraft);
    }
  }
  const finishWardrobeIntro = useCallback(() => setWardrobeDeviceIntro(false), []);
  const deviceDriver = workshop && !wardrobeOpen && !stationActive ? garageDriver : null;
  const activeDriver = wardrobeOpen ? driver : deviceDriver ? null : garageDriver;
  const driverPose = vehicleEmotes ? emotePose : garageDriverPose;
  const panel = garageDoorForEmote(panelEmote) ?? garagePanelForEmote(panelEmote);
  const panelPose = panel ? vehicleFit?.panels?.[panel] : undefined;
  const panelTarget = useMemo(() => panelPose ? { hinge: panelPose.hinge, clearance: vehicleFit?.clearance, actor: characterActor } : undefined,
    [panelPose, vehicleFit?.clearance]);
  const staticPanelPose = vehicleFit?.clearance ? undefined : panelPose;
  const aspect = width / Math.max(1, height);
  const verticalFov = (horizontal: number) => (2 * Math.atan(Math.tan((horizontal * Math.PI) / 360) / aspect) * 180) / Math.PI;
  // Look into the authored corner from inside the room. The tighter horizontal
  // frame keeps the two connected walls across a landscape viewport.
  const fov = garageView === "Dashboard" ? vehicleId === "timecar" ? Math.max(60, verticalFov(100)) : Math.max(38, verticalFov(76))
    : garageView === "Driver Door" ? Math.max(44, verticalFov(85)) : closeShot && vehicleId && GARAGE_STATIONS[vehicleId].kind === "wheel"
    ? Math.max(52, verticalFov(95))
    : driverStage && aspect >= 1 ? Math.max(33, verticalFov(75)) : Math.max(60, verticalFov(75));
  const cameraPosition = driverStage ? DRIVER_STAGE_CAMERA : STANDARD_STAGE_CAMERA;
  useLayoutEffect(() => { requestFrame(); }, [stageVisible, width, height, driverStage, heroLayout, sandboxPicker, wardrobeOpen, characterOnly, workshop, zoom, reducedMotion, requestFrame, garageView, garageTab, vehicleId, fleetVehicle, fleetPhase, fullInspection, customizing, catalogLeft, inspectionView, detailedVehicle, settledVehicle, stationActive, insideCar, panelsHidden]);
  useLayoutEffect(() => {
    if (stageVisible && wardrobeOpen) return useCharacterPreviewStore.subscribe(() => requestFrame());
  }, [stageVisible, wardrobeOpen, requestFrame]);
  useFrame(({ frameloop, invalidate, scene }, delta) => {
    if (!stageVisible) return;
    // Keep one actor parent for cockpit motion and cancel that transform in
    // the fitting room so the character stays centered on its own stage.
    if (characterOnly && characterActor.current && motion.current) {
      motion.current.updateWorldMatrix(true, false);
      characterActor.current.matrix.copy(motion.current.matrixWorld).invert().multiply(FITTING_ACTOR_TRANSFORM);
      characterActor.current.matrixWorldNeedsUpdate = true;
    }
    const camera = cameraRef.current;
    if (!camera || !width || !height) return;
    const aim = cameraAim.current!;
    const rotation = fittingOrbit.current!;
    const { position, target, offset, anchorRotation, pivot, lookAt } = aim;
    const wardrobe = wardrobeOpen ? useCharacterPreviewStore.getState() : null;
    const emotesInGarage = Boolean(wardrobe && !characterOnly &&
      (import.meta.env.DEV || import.meta.env.MODE === "staging"));
    const area = workshop && !browsing && !closeShot && !panelsHidden ? useCharacterPreviewStore.getState().viewport : null;
    const viewKey = wardrobe ? `wardrobe:${wardrobe.camera}:${wardrobe.focusRevision}:${insideCar}:${characterOnly}` : `garage:${garageView}:${inspectionView}:${detailActive ? detail : ""}`;
    const firstFrame = aim.initializedCamera !== camera;
    const viewChanged = aim.renderedView !== viewKey;
    const inspection = characterOnly && !insideCar ? wardrobe : null;
    if (firstFrame || viewChanged) {
      if (resetInspectionOrbit(rotation, firstFrame ? null : aim.renderedInspectionRevision, inspection))
        orbitIdle.current?.cancel();
    }
    if (firstFrame || viewChanged || stationActive && !aim.inStation) aim.held = false;
    else if (!exteriorInspection && vehicleId && aim.renderedVehicle && vehicleId !== aim.renderedVehicle) {
      // Keep the rendered framing, including an in-progress orbit, until the
      // player changes the camera. A new car's mounts can be far apart.
      aim.held = true;
      aim.heldPosition.copy(camera.position);
      aim.heldTarget.copy(pivot);
      aim.heldOffset.set((camera.view?.offsetX ?? 0) / width, (camera.view?.offsetY ?? 0) / height);
      aim.heldFov = camera.fov;
      aim.heldNear = camera.near;
    }
    aim.renderedVehicle = vehicleId;
    aim.renderedView = viewKey;
    aim.renderedInspectionRevision = inspection?.focusRevision ?? null;
    aim.inStation = stationActive;

    // Frame the shared deck until a requested cabin or detail anchor is ready.
    let bayShot = workshop && !wardrobeOpen;
    if (bayShot) {
      position.set(...vehicleEye).add(bayCenter);
      target.copy(bayCenter).setY(vehicleAimHeight);
    } else {
      position.set(...cameraPosition);
      target.set(0, driverStage ? 1.17 : 1.35, 0);
    }
    let lensZoom = zoom;
    let lensFov = fov;
    let lensNear = near;
    let portraitShift = 0;
    let drivingSetShot: string | undefined;
    let missingActorShot = false;
    if (!aim.held && garageView !== "Showroom") {
      const occupiedShot = garageView === "Cockpit" && stationActive
        ? findPreviewAnchor(aim.anchors, turntable, "garage-cockpit-camera") : undefined;
      const shot = occupiedShot ?? findPreviewAnchor(aim.anchors, turntable, `garage-view-${garageView}`);
      if (shot) {
        bayShot = false;
        drivingSetShot = shot.userData.drivingSetShot;
        shot.getWorldPosition(target);
        shot.children[0].getWorldPosition(position);
        if (garageView === "Cockpit") lensZoom = Math.min(1.2, zoom);
      }
    }
    if (wardrobe && !aim.held) {
      const view = wardrobe;
      const wide = !characterOnly && view.camera === "Whole car";
      const cockpit = insideCar ? findPreviewAnchor(aim.anchors, turntable, wide ? "character-cockpit-overview" : "character-cockpit-camera") : undefined;
      const anchor = cockpit || wide || insideCar ? undefined : findPreviewAnchor(aim.anchors, characterActor.current, "garage-driver");
      missingActorShot = !wide && !insideCar && !anchor;
      if (wide && !cockpit) lensZoom = view.zoom;
      if (cockpit) {
        drivingSetShot = cockpit.userData.drivingSetShot;
        cockpit.children[0].getWorldPosition(position);
        cockpit.getWorldPosition(target);
      } else if (wide && emotesInGarage && panelPose && vehicleFit?.clearance) {
        const { car } = vehicleFit.clearance;
        car.getWorldPosition(target);
        panelPose.hinge.pivot.getWorldPosition(offset).sub(target).setY(0).normalize();
        if (offset.lengthSq() > .001) {
          target.addScaledVector(offset, .62).setY(1.15);
          offset.applyAxisAngle(camera.up, -.38).multiplyScalar(aspect < 1 ? 5.3 : 4.6);
          position.copy(target).add(offset).addScaledVector(camera.up, 1.46);
        }
      } else if (anchor) {
        const eyeHeight = view.camera === "Face" ? 1.56 : view.camera === "Hands" ? 1.12 : .9;
        const distance = view.camera === "Face" ? .52 : view.camera === "Hands" ? 1.95 : characterOnly ? 3.6 : 4.25;
        const scale = anchor.getWorldScale(aim.scale).y;
        let radius = distance * scale / MathUtils.clamp(view.zoom, CHARACTER_ZOOM_MIN, CHARACTER_ZOOM_MAX);
        if (view.camera !== "Selected item") radius *= Math.max(1, height / Math.max(1, area?.height || height) * .72);
        anchor.getWorldPosition(target);
        target.setY(target.y + eyeHeight * scale);
        const body = characterOnly && (view.camera === "Full body" || view.camera === "Whole car")
          ? anchor.userData.fittingBody as FittingBodyFrame | undefined : undefined;
        if (body) {
          anchor.getWorldPosition(target).y += body.centerY * scale;
          lensZoom = fullBodyZoom(body, fov, height, area?.width || width, area?.height || height)
            * MathUtils.clamp(view.zoom, CHARACTER_ZOOM_MIN, CHARACTER_ZOOM_MAX);
          offset.copy(FITTING_BODY_DIRECTION).multiplyScalar(body.distance * scale);
          orientFittingCameraOffset(offset, anchorRotation, true);
        } else if (view.camera === "Selected item") {
          const bag = view.selectedPiece === "bag" ? findPreviewAnchor(aim.anchors, anchor, "driver-shop-bag") : undefined;
          const frameSpace = bag ?? anchor.parent!.parent!;
          const key = [anchor.uuid, anchor.children[0]?.uuid, bag?.uuid, bag?.children[0]?.uuid, view.focusRevision, view.selectedPiece, driver?.wardrobe?.set, driver?.wardrobe?.shirt, driver?.wardrobe?.waist, driver?.appearance?.glasses, width, height, area?.width, area?.height].join(":");
          if (aim.itemKey !== key) {
            const shot = clothingFrame(bag ?? anchor, view.selectedPiece, fov, area?.width && area.height ? area.width / area.height : aspect);
            // Follow the animated bag grip. Garments keep the existing fixed stage shot.
            aim.itemCenter.copy(shot.center);
            frameSpace.worldToLocal(aim.itemCenter);
            aim.itemDistance = shot.distance * height / Math.max(1, area?.height || height);
            aim.itemKey = key;
          }
          frameSpace.localToWorld(target.copy(aim.itemCenter));
          radius = aim.itemDistance / MathUtils.clamp(view.zoom, CHARACTER_ZOOM_MIN, CHARACTER_ZOOM_MAX);
          anchor.parent!.parent!.getWorldQuaternion(anchorRotation);
          orientFittingCameraOffset(offset.set(0, radius * .06, radius), anchorRotation, characterOnly);
        } else if (view.camera === "Hair" || view.camera === "Eyes" || view.camera === "Makeup") {
          const eyeFocus = findPreviewAnchor(aim.anchors, anchor, "villager-eye-focus");
          const head = eyeFocus ?? findPreviewAnchor(aim.anchors, anchor, "head");
          if (head) {
            head.getWorldPosition(target);
            if (!eyeFocus) target.y += .065 * scale;
            if (aim.portraitAnchor !== head) {
              const waist = findPreviewAnchor(aim.anchors, anchor, "spine_03");
              const length = waist && (target.y - waist.getWorldPosition(offset).y - .03 * scale);
              aim.eyeToWaist = length && length > 0 ? length : .49 * scale;
              aim.portraitAnchor = head;
            }
          } else {
            anchor.getWorldPosition(target).y += 1.57 * scale;
          }
          const visibleHeight = area?.height || height;
          lensFov = PORTRAIT_FOV;
          lensNear = .025;
          radius = wardrobePortraitDistance(view.camera, head ? aim.eyeToWaist : .49 * scale,
            height, area?.width || width, visibleHeight, width < height) / MathUtils.clamp(view.zoom, CHARACTER_ZOOM_MIN, CHARACTER_ZOOM_MAX);
          portraitShift = (.5 - wardrobeEyeLine(view.camera)) * visibleHeight;
          (characterActor.current ?? anchor).getWorldQuaternion(anchorRotation);
          orientFittingCameraOffset(offset.set(0, radius * .055, radius), anchorRotation, characterOnly);
        } else if (view.camera === "Face") {
          const focus = findPreviewAnchor(aim.anchors, anchor, "villager-face-focus");
          const head = focus ?? findPreviewAnchor(aim.anchors, anchor, "head");
          if (head) {
            head.getWorldPosition(target);
            if (!focus) target.setY(target.y + .035 * scale);
          }
          (anchor.parent?.parent ?? anchor).getWorldQuaternion(anchorRotation);
          orientFittingCameraOffset(offset.set(0, radius * .13, radius), anchorRotation, characterOnly);
        } else {
          // In an open garage shot follow the vehicle, but in the dressing
          // room keep the camera fixed while the actor pivots independently.
          (characterActor.current ?? anchor).getWorldQuaternion(anchorRotation);
          orientFittingCameraOffset(offset.set(radius * .14, radius * .08, radius), anchorRotation, characterOnly);
        }
        position.copy(target).add(offset);
      }
    }
    let detailShot = false;
    if (detailActive && detail && !aim.held) {
      const subject = findPreviewAnchor(aim.anchors, turntable, "selection-vehicle-glb");
      const views = subject?.userData.details as ReturnType<typeof vehicleDetailViews> | undefined;
      const shot = views?.[detail];
      if (subject && shot) {
        subject.localToWorld(target.copy(shot.at));
        subject.localToWorld(position.copy(shot.eye));
        lensZoom = zoom * detailZoom(shot, fov, height, area?.width || width, area?.height || height);
        detailShot = true;
      }
    }
    let inspectionCut=false;
    let rimHeight=0;
    if (inspectionView!=="Exterior" && (fleetVehicle || vehicleId && detailedVehicle===vehicleId)) {
      const subject=findPreviewAnchor(aim.anchors,turntable,"selection-vehicle-glb");
      const station=vehicleId && GARAGE_STATIONS[vehicleId];
      if (subject && subject.userData.model===(fleetVehicle?.id??vehicleId)) {
        if (inspectionView==="Engine" || inspectionView==="Rims") {
          const views=subject.userData.details as ReturnType<typeof vehicleDetailViews>|undefined;
          const shot=views?.[inspectionView==="Engine"?"induction":"wheel"];
          if (shot) {
            target.copy(shot.at);
            position.copy(shot.eye);
            lensFov=fov;
            if (inspectionView==="Rims") rimHeight=shot.rise;
            const coverage=inspectionView==="Engine"?.91:.93;
            lensZoom=zoom*detailZoom(shot,fov,height,width*coverage,height*coverage);
            inspectionCut=true;
          }
        } else if (station?.kind==="wheel") {
          const [x,y,z]=station.rim;
          const [,seatY,seatZ]=station.seat;
          const seats=inspectionView==="Seats";
          position.set(seats?0:x*.31,Math.min(station.roof-.18,y+.26),seats?z+.08:seatZ-.10);
          target.set(seats?0:x*.38,seats?seatY+.33:y+.04,seats?seatZ-.23:z+.27);
          lensFov=Math.min(128,Math.max(seats?71:64,verticalFov(seats?105:100)));
          lensZoom=zoom;
          inspectionCut=true;
        }
        if(inspectionCut){
          subject.localToWorld(position);
          subject.localToWorld(target);
          rimHeight *= subject.matrixWorld.getMaxScaleOnAxis();
          lensNear=.015;
        }
      }
    }
    if (firstFrame && roomCamera && !reducedMotion && !browsing) {
      aim.initializedCamera = camera;
      pivot.set(0, 0, -1).applyQuaternion(camera.quaternion)
        .multiplyScalar(Math.max(.1, camera.position.distanceTo(target))).add(camera.position);
      invalidate();
      return;
    }
    // Garments can temporarily remove their anchor while the replacement GLB
    // loads. Preserve the last *visible* frame rather than jumping to the
    // default camera behind the garage and blending back through its walls.
    if (missingActorShot && !firstFrame) return;
    if (aim.held) {
      position.copy(aim.heldPosition);
      target.copy(aim.heldTarget);
      if (garageView === "Cockpit") lensZoom = Math.min(1.2, zoom);
      if (wardrobe?.camera === "Whole car" && !insideCar) lensZoom = wardrobe.zoom;
    }
    const wholeCar = bayShot && !inspectionCut && !detailShot && !aim.held;
    const orbiting = fittingOrbitEnabled && (rotation.yaw !== 0 || rotation.pitch !== 0);
    if (orbiting && !aim.held) {
      rotation.pitch = orbitGarageCamera(position, target, rotation.yaw, rotation.pitch, rotation.sphere,
        wholeCar ? vehicleEyeCeiling : undefined);
    }
    let boundedCamera = false;
    // The whole-car view cuts away foreground walls with inspectionNear. Clamping
    // it to the partial wall mesh forces the eye into the bay at front angles
    // and makes the fitted lens widen to almost 180 degrees.
    if (!wholeCar && (emotesInGarage || !aim.held && (bayShot || garageView !== "Showroom" || insideCar || fittingOrbitEnabled))) {
      const bounds = findPreviewAnchor(aim.anchors, scene, "garage-camera-envelope")?.userData.bounds;
      if (bounds && !bounds.isEmpty()) {
        aim.cameraMin.copy(bounds.min).addScalar(.30);
        aim.cameraMax.copy(bounds.max).addScalar(-.35);
        aim.cameraMin.y = Math.max(.30, aim.cameraMin.y);
        position.clamp(aim.cameraMin, aim.cameraMax);
        if (emotesInGarage) target.clamp(aim.cameraMin, aim.cameraMax);
        boundedCamera = true;
      }
    }
    const garageOffset = workshop && !wardrobeOpen && !closeShot && garageTab !== "abilities" ? .07 : 0;
    // Give inspection the full bay. In the studio, follow the active tab's
    // viewport, which can change without a canvas resize.
    const bayView = panelsHidden ? "hidden" : fullInspection ? "inspect" : customizing ? "customizer"
      : browsing ? "catalog" : "studio";
    const opening = wholeCar ? vehicleOpening(width, height, bayView, catalogLeft, area) : area;
    const offsetX = panelsHidden ? 0 : opening?.width ? width / 2 - (opening.left + opening.width / 2)
      : aim.held ? aim.heldOffset.x * width : width * (sandboxPicker ? .15 : garageOffset);
    const offsetY = portraitShift + (panelsHidden || inspectionCut ? 0 : opening?.height ? height / 2 - (opening.top + opening.height / 2)
      : aim.held ? aim.heldOffset.y * height : wardrobeOpen ? height * .055 : heroLayout && aspect < 1 ? -height * .04 : 0);
    aim.initializedCamera = camera;
    const drivingSetCut = drivingSetShot && drivingSetShot !== aim.drivingSetShot;
    aim.drivingSetShot = drivingSetShot;
    const blend = inspectionCut || browsing && viewChanged || firstFrame || reducedMotion || drivingSetCut
      ? 1 : 1 - Math.exp(-(closeShot ? 2.8 : 4.5) * Math.min(delta, .1));
    if (blend === 1) {
      pivot.copy(target);
      camera.position.copy(position);
    } else if (wholeCar && pivot.distanceToSquared(target) < 1e-6) {
      pivot.copy(target);
      blendGarageOrbit(camera.position, pivot, position, blend, rotation.sphere);
    } else {
      // Moving between subjects or entering the workshop.
      blendCharacterCamera(camera.position, pivot, position, target, blend, aim);
    }
    if (boundedCamera) camera.position.clamp(aim.cameraMin, aim.cameraMax);
    camera.quaternion.setFromRotationMatrix(lookAt.lookAt(camera.position, pivot, camera.up));
    const currentX = camera.view?.offsetX ?? (roomCamera ? 0 : offsetX);
    const currentY = camera.view?.offsetY ?? (roomCamera ? 0 : offsetY);
    const cameraFov = aim.held ? aim.heldFov : lensFov;
    // Use the actual blended eye, including the arc around the left rack.
    // Lens zoom and framing remain independent of the selected vehicle.
    if (wholeCar && opening) {
      const range = position.distanceTo(target);
      const elevation = Math.asin(MathUtils.clamp((position.y - target.y) / range, -1, 1));
      lensZoom *= showroomZoom(bayFrame, range, elevation, cameraFov, height, opening.width, opening.height, vehicleAimHeight - bayFrame.centerY);
    }
    // The pivot leaves the bay center on the way to a detail shot. Measure
    // depth along the current view so the near plane cannot cut the car.
    let cameraNear = aim.held ? aim.heldNear : lensNear;
    if (!aim.held && rimHeight > 0) {
      cameraNear = rimInspectionNear(lensNear, camera.position.distanceTo(pivot), rimHeight);
    } else if (!aim.held && bayShot && !inspectionCut) {
      const toEye = aim.eye.subVectors(camera.position, bayCenter);
      toEye.y -= vehicleAimHeight;
      cameraNear = inspectionNear(lensNear, toEye.dot(aim.nextEye.setFromMatrixColumn(lookAt, 2)));
    }
    const reframing = Math.abs(currentX - offsetX) > .01 || Math.abs(currentY - offsetY) > .01
      || Math.abs(camera.zoom - lensZoom) > .0001 || Math.abs(camera.fov - cameraFov) > .01;
    const resize = camera.view?.fullWidth !== width || camera.view?.fullHeight !== height;
    const rotated = camera.view?.enabled && (camera.view.fullWidth < camera.view.fullHeight) !== (width < height);
    const lensChanged = reframing || camera.fov !== cameraFov || camera.near !== cameraNear || camera.zoom !== lensZoom;
    // Rotation redefines the screen coordinates immediately. An old portrait
    // shift applied to a landscape lens can put the actor behind the header.
    const lensBlend = reframing && !rotated ? blend : 1;
    camera.fov = MathUtils.lerp(camera.fov, cameraFov, lensBlend);
    camera.near = cameraNear;
    camera.zoom = MathUtils.lerp(camera.zoom, lensZoom, lensBlend);
    if (resize || currentX !== offsetX || currentY !== offsetY) {
      camera.setViewOffset(width, height, MathUtils.lerp(currentX, offsetX, lensBlend), MathUtils.lerp(currentY, offsetY, lensBlend), width, height);
    } else if (lensChanged) camera.updateProjectionMatrix();
    if (frameloop === "demand" && (!compact || stationary || reducedMotion) &&
      (reframing || camera.position.distanceToSquared(position) > .000001 || pivot.distanceToSquared(target) > .000001)) invalidate();
  }, -.25);
  const unavailable = displayedVehicleId && <MissingVehicle model={displayedVehicleId} onSettled={vehicleMissing} cockpit={insideCar} visible={!characterOnly} />;
  return (
    <>
      <GarageEnvironment onSettled={roomSettled} showroomEffects={!wardrobeOpen} />
      {fittingRoom && roomReady && <FittingMirrorDisplay />}
      {stageVisible && !fleetVehicle && loadLabel && <PreviewLoadingStatus label={loadLabel} />}
      <PerspectiveCamera ref={cameraRef} name="garage-preview-camera" makeDefault>
        {fittingOrbitEnabled && <FittingCameraOrbit onDrag={orbitCamera} onDragEnd={finishOrbit} />}
      </PerspectiveCamera>

      {deviceDriver && <GarageDeviceActor choice={deviceDriver} activity={JSON.stringify([vehicleId, fleetVehicle?.id, garageTab, fullInspection, customizing, inspectionView, detail])} />}
      <group position={workshop && !wardrobeOpen ? bayCenter : undefined}>
      <PreviewTurntable onReady={setTurntable} inspectExterior={exteriorInspection && stageReady} spin={showPlatform && !workshop && !wardrobeOpen && !stationary && !reducedMotion && garageView === "Showroom"}
        onStickOrbit={exteriorInspection && fittingOrbitEnabled && stageReady ? orbitBy : undefined}
        locked={!stageReady || inspectionView!=="Exterior" || detailActive || (!vehicleId && !fleetVehicle) || wardrobeOpen || stationActive && garageView !== "Showroom"} restoreAngle={wardrobeOpen}>
        <group rotation={[0, Math.PI / 2, 0]}>
          <group ref={motion}>
            {activeDriver && (characterOnly || driverPose) && <group ref={characterActor} matrixAutoUpdate={!characterOnly}
              position={staticPanelPose?.position ?? driverPose?.position} scale={driverPose?.scale}
              rotation={[0, staticPanelPose?.yaw ?? driverPose?.yaw ?? 0, 0]}>
              <group name={wardrobeOpen ? "character-driver-shadow" : "garage-driver-shadow"}>
                <PreviewContactShadow footprint={[.55, .46]} offset={[0, 0]} />
              </group>
              <GaragePanelTarget.Provider value={panelTarget}>
                <GarageDeviceCue.Provider value={wardrobeIntro ? { mode: "intro", onDone: finishWardrobeIntro } : null}>
                <GarageDriver choice={activeDriver} paused={stationary && exteriorInspection} previewPacks={wardrobeOpen} upright={characterOnly || Boolean(panelPose || insideCar && vehicleFit?.clearance)}
                  leanFit={vehicleEmotes ? vehicleFit?.lean : undefined} mirrorFit={vehicleEmotes ? vehicleFit?.mirror : undefined}
                  cockpit={!characterOnly && (vehicleEmotes || garageOpen) ? vehicleFit?.cockpit : undefined} />
                </GarageDeviceCue.Provider>
              </GaragePanelTarget.Provider>
            </group>}
            {fleetVehicle && ((stageVisible && fleetPhase === "loading") || fleetPhase === "ready") &&
              <AssetBoundary key={fleetVehicle.id} fallback={null} onError={() => settleFleetPreview(fleetVehicle, "failed")}>
                <Suspense fallback={null}>
                  <GarageFleetPreview vehicle={fleetVehicle} active={stageVisible}/>
                </Suspense>
              </AssetBoundary>}
            {displayedVehicleId && <Suspense fallback={null}>
              <AssetBoundary key={displayedVehicleId} fallback={unavailable}>
                <StagedVehiclePreviewModel session={detailSession} browse={browsing && !fullInspection && reviewModel !== vehicleId} unavailable={unavailable}
                  platform={workshop && !wardrobeOpen ? "garage" : DEFAULT_PREVIEW_PLATFORM} model={displayedVehicleId} driver={activeDriver} previewPacks={vehicleEmotes}
                  motion={motion} onDriverFit={reportDriverFit} onSettled={vehicleReady} allowDriver={roomReady}
                  garageOpen={garageOpen} garageCameraAnchors={workshop} reducedMotion={reducedMotion} diagnostics={!wardrobeOpen}
                  summon={Boolean(settledVehicle && waitingForCar && !stationary && !reducedMotion)}>
                  {turntable && (!workshop || wardrobeOpen) && <VehiclePlatform turntable={turntable} floorCaptureRate={fittingRoom || stationary ? 12 : undefined} />}
                </StagedVehiclePreviewModel>
              </AssetBoundary>
            </Suspense>}
          </group>
        </group>
      </PreviewTurntable>
      </group>
      {workshop && !wardrobeOpen && <VehiclePlatform center={bayCenter} floorCaptureRate={browsing ? 3 : 12}/>}

    </>
  );
}
