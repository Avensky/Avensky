import { lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Group, Mesh, Raycaster, Vector2, Vector3, type Intersection, type Object3D } from "three";
import type { CharacterChoice } from "../characters/characterCatalog";
import { GarageIdleAnimation, notifyCharacterPoke, notifyGarageIdleAnimation } from "../dialogue/garageDialogueRuntime";
import type { CreatorEmoteMode } from "../characters/garageEmotes";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { getGarageMotion, setGaragePreview, type GarageEntryShot } from "./LiveGarage";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { garageRoomEditorCamera } from "./garageRoomEditorCamera";
import { roomWalker, WalkContext, type GarageWalker } from "./garageWalkInput";
import { GarageDeviceCue } from "../characters/garageDeviceCue";
import { finishGarageDeviceReturn, useGarageDeviceSession } from "./garageDeviceSession";
import { useGarageWalk } from "./useGarageWalk";
import { garageMenuCamera } from "./garageMenuCamera";
import { boardingCamera, departureCamera, insideDepartureCar } from "./garageBoarding";
import { useGarageParkingVehicle } from "./garageParkingVehicle";
import { GarageParkingMotion } from "./GarageParkingMotion";
import { garageParkingCamera } from "./garageParkingCamera";
import { useGarageParking } from "./garageParkingStore";
import { GarageExitApron } from "./GarageExitApron";
import { physicalGarage } from "../social/openWorld";
import { useSocialStore } from "../../store/social/socialStore";
import { GarageMenuMarkers } from "./garageMenuMarkers";
import { GarageRoom } from "./GarageMenuFurnishings";
import { moveGarageOrbitStick } from "./garageEntryInteraction";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { bindRosterSticks } from "./rosterStickControls";
import { ROSTER_HEADING, rosterCamera, type CharacterGarageShot, type CharacterGarageView, type CreatorFrame } from "./rosterCamera";

const GarageBoardingPerformance = lazy(() => import("./GarageBoardingPerformance").then(module => ({ default: module.GarageBoardingPerformance })));
const GarageDriver = lazy(() => import("../characters/GarageDriver").then(module => ({ default: module.GarageDriver })));
export type GarageCharacterSelection = { careerId?: string; choice: CharacterChoice; mode: CharacterGarageView; creatorFrame?: CreatorFrame; creatorEmotes?: CreatorEmoteMode };

function LoadingBoarding() {
  useLayoutEffect(() => {
    const timeout = window.setTimeout(() => {
      useGarageParking.getState().failDeparture("The driver animation is still loading. Try Enter World again.");
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, []);
  return null;
}

function UnavailableBoarding() {
  useLayoutEffect(() => {
    useGarageParking.getState().failDeparture("The driver animation could not load. Try Enter World again.");
  }, []);
  return null;
}

function UnavailableRosterActor({ settled }: { settled: (available: boolean) => void }) {
  useLayoutEffect(() => settled(false), [settled]);
  return null;
}

type ActorShot = GarageEntryShot & { rigId?: string } & Partial<Pick<CharacterGarageShot, "fitPortrait">>;

function setActorAvailability(shot: ActorShot, asset: { available?: boolean }, available: boolean, mode: CharacterGarageView) {
  asset.available = available;
  if (mode !== "main") shot.subject = available ? "ready" : "unavailable";
}

function bindActorInput(shot: ActorShot, actor: NonNullable<ActorShot["actor"]>) {
  shot.actor = actor;
  return () => { if (shot.actor === actor) delete shot.actor; };
}

function RosterActor({ choice, mode, creatorFrame, creatorEmotes, shot, walker }: GarageCharacterSelection & { shot: ActorShot; walker?: GarageWalker }) {
  const pivot = useRef<Group>(null);
  useGarageWalk(pivot, walker);
  const returning = useGarageDeviceSession(s => Boolean(walker && s.returning === walker.owner));
  const finishReturn = useCallback(() => { if (walker) finishGarageDeviceReturn(walker.owner); }, [walker]);
  useLayoutEffect(() => () => { if (returning) finishReturn(); }, [returning, finishReturn]);
  const actorAsset = useMemo(() => ({ rigId: choice.id, available: undefined as boolean | undefined }), [choice.id]);
  const portraitRig = useRef<{ shot: ActorShot; id: string; head: Object3D; waist: Object3D; eyes: boolean } | null>(null);
  const portraitPoints = useMemo(() => ({ position: new Vector3(), waist: new Vector3(), forward: new Vector3() }), []);
  const gl = useThree(s => s.gl);
  const camera = useThree(s => s.camera);
  const invalidate = useThree(s => s.invalidate);
  const settled = useCallback((available: boolean, rigId?: string) => {
    if (available && (rigId !== choice.id || (shot.rigId && rigId !== shot.rigId))) return;
    setActorAvailability(shot, actorAsset, available, mode);
    invalidate();
  }, [actorAsset, shot, mode, choice.id, invalidate]);
  useFrame(() => {
    if ((mode !== "profile" && mode !== "create") || shot.subject !== "ready" || !pivot.current) return;
    let landmarks = portraitRig.current;
    if (landmarks?.shot === shot && landmarks.id === choice.id) {
      if (creatorFrame !== "eyes") return;
    } else {
      const eyes = mode === "create" && pivot.current.getObjectByName("villager-eye-focus");
      const head = eyes || pivot.current.getObjectByName("head");
      const waist = pivot.current.getObjectByName("spine_03");
      if (!head || !waist) return;
      landmarks = portraitRig.current = { shot, id: choice.id, head, waist, eyes: Boolean(eyes) };
    }
    const position = landmarks.head.getWorldPosition(portraitPoints.position);
    const waistHeight = landmarks.waist.getWorldPosition(portraitPoints.waist).y + .03;
    // The eye marker is authored facing +Z at bind and follows the posed head.
    // A player can enter this tab after turning the actor to any heading.
    const forward = (landmarks.eyes ? landmarks.head : pivot.current).getWorldDirection(portraitPoints.forward);
    shot.fitPortrait?.(position.y + (landmarks.eyes ? 0 : .065), waistHeight, position.x, position.z, Math.atan2(forward.x, forward.z));
  }, -1.25);
  useLayoutEffect(() => {
    const turn = (radians: number) => {
      if (!radians || !pivot.current || useGarageParking.getState().departurePhase) return;
      pivot.current.rotation.y = (pivot.current.rotation.y + radians) % (Math.PI * 2);
      invalidate();
    };
    const ray = new Raycaster(), xy = new Vector2();
    const nearActor = new Box3(new Vector3(-.75, -.1, -.75), new Vector3(.75, 2.05, .75));
    const hits: Intersection[] = [];
    return bindActorInput(shot, {
      turn,
      poke: mode === "main" ? notifyCharacterPoke : undefined,
      hit(clientX, clientY) {
        const rect = gl.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height || !pivot.current || useGarageParking.getState().departurePhase) return false;
        xy.set(2 * (clientX - rect.left) / rect.width - 1, 1 - 2 * (clientY - rect.top) / rect.height);
        ray.setFromCamera(xy, camera);
        const { x, z } = pivot.current.position;
        nearActor.min.set(x - .75, -.1, z - .75);
        nearActor.max.set(x + .75, 2.05, z + .75);
        if (!ray.ray.intersectsBox(nearActor)) return false;
        // Test actual visible outfit geometry once on press. Captured moves use only their X delta.
        const actor = pivot.current.getObjectByName("garage-driver");
        hits.length = 0;
        actor?.traverseVisible(part => {
          if (!hits.length && part instanceof Mesh) part.raycast(ray, hits);
        });
        return hits.length > 0;
      },
    });
  }, [gl, camera, invalidate, shot, mode]);
  return <group name="roster-character-pivot" ref={pivot} userData={{ actorAsset }} rotation-y={ROSTER_HEADING}>
    <PreviewContactShadow footprint={[.52, .46]} />
    <AssetBoundary resetKey={choice.id} fallback={<UnavailableRosterActor settled={settled} />}>
      <GarageIdleAnimation.Provider value={mode === "main" ? notifyGarageIdleAnimation : null}>
        <WalkContext.Provider value={walker ?? null}>
        <GarageDeviceCue.Provider value={returning ? { mode: "stow", onDone: finishReturn } : null}>
        <Suspense fallback={null}><GarageDriver choice={choice} upright rosterPreview creatorEmotes={creatorEmotes}
          onSettled={settled} /></Suspense>
        </GarageDeviceCue.Provider>
        </WalkContext.Provider>
      </GarageIdleAnimation.Provider>
    </AssetBoundary>
  </group>;
}

/** Install just the selected actor in the already-mounted room; row thumbnails have no scene. */
export function RosterGaragePreview({ choice, mode, creatorFrame, creatorEmotes, homeVisit = false }: Omit<GarageCharacterSelection, "choice"> & { choice?: CharacterChoice; homeVisit?: boolean }) {
  const driving = useGarageParking(s => mode === "main" && s.driving);
  const drivingView = useGarageParking(s => s.cameraView);
  const departure = useGarageParking(s => mode === "main" ? s.departurePhase : null);
  const shared = useSocialStore(s => mode === "main" && Boolean(physicalGarage(s.view)));
  const arriving = departure === "arriving";
  const boarding = departure === "boarding";
  const rolling = driving || departure === "rolling" || departure === "outside";
  const { model } = useGarageParkingVehicle();
  const reduced = Boolean(departure && !arriving && (document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const departureView = reduced ? "still" : rolling ? (departure ? "driver" : drivingView) : boarding ? "door" : undefined;
  const parkingKey = useSocialStore(s => {
    const profile = s.view?.profile;
    return profile ? JSON.stringify([profile.id, profile.active_character_id]) : "local";
  });
  const walker = useMemo(() => mode === "main" && !shared && !arriving ? roomWalker(parkingKey) : undefined,
    [mode, parkingKey, shared, arriving]);
  const shotModel = departureView === "driver" || boarding || reduced ? model : undefined;
  const roomEditorOpen = useGarageEditor(s => mode === "main" && s.page === "room");
  const editorFrame = useGarageEditor(s => roomEditorOpen ? s.cameraProp : null);
  // Changing rigs has a new measured endpoint. Color and makeup changes keep
  // the existing shot and in-flight interpolation.
  const creatorRig = mode === "create" ? choice?.id : undefined;
  const shot = useMemo(() => {
    if (departureView === "driver") return shotModel ? departureCamera(shotModel, garageParkingCamera(), driving) : garageParkingCamera(true);
    if (departureView === "chase") return garageParkingCamera();
    if (departureView && shotModel) return boardingCamera(shotModel, departureView === "still");
    if (roomEditorOpen) return garageRoomEditorCamera(editorFrame);
    if (walker) return garageMenuCamera("enter_world", undefined, walker);
    return Object.assign(rosterCamera(mode === "main" ? "roster" : mode, creatorFrame), { rigId: creatorRig });
  }, [departureView, driving, shotModel, roomEditorOpen, editorFrame, mode, creatorFrame, creatorRig, walker]);
  useLayoutEffect(() => {
    setGaragePreview({ shot,
      room: mode === "main" && !arriving ? <GarageRoom mode="parked" /> : homeVisit ? <GarageRoom mode="visit" /> : null,
      loadBayDetail: (mode === "main" && !arriving) || homeVisit, demand: true, shadows: false, contents: <>
      {choice && !arriving && !driving && !roomEditorOpen && <RosterActor walker={walker} shot={shot} choice={choice} mode={mode} creatorFrame={creatorFrame} creatorEmotes={creatorEmotes} />}
      {mode === "main" && !arriving && <>
        {departure && model && <AssetBoundary resetKey={parkingKey} fallback={<UnavailableBoarding />}>
          <Suspense fallback={<LoadingBoarding />}><GarageBoardingPerformance model={model} characterId={choice?.id} fixed={reduced} /></Suspense>
        </AssetBoundary>}
        <GarageParkingMotion parkingKey={parkingKey} previewOnly={shared}
          inside={() => departureView === "driver" && (driving || insideDepartureCar())} />
        {!shared && <GarageExitApron />}
        {!driving && !departure && !roomEditorOpen && <GarageMenuMarkers />}
      </>}
    </> });
  }, [choice, mode, shared, arriving, creatorFrame, creatorEmotes, shot, driving, rolling, departure, departureView, reduced, model, roomEditorOpen, parkingKey, homeVisit, walker]);
  // Reframe the same actor when switching panels. Release the scene only on leaving this preview.
  useLayoutEffect(() => () => setGaragePreview(null), []);
  useLayoutEffect(() => {
    const motion = getGarageMotion();
    if (driving || departure || roomEditorOpen) {
      moveGarageOrbitStick(motion, 0, 0, 0);
      return;
    }
    return bindRosterSticks((x, y, turn, elapsed) => {
      moveGarageOrbitStick(motion, x, y, elapsed);
      if (turn) {
        motion.idle?.activity();
        shot.actor?.turn(turn * elapsed * 2.6);
      }
    });
  }, [shot, driving, departure, roomEditorOpen]);
  return null;
}
