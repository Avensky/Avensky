import type { Camera, Object3D, Mesh } from "three";
import { useNetworkStore } from "../../../store/session/networkStore";
import { useWorldStore, type MapSnapshot } from "../../../store/world/worldStore";
import { useSocialStore } from "../../../store/social/socialStore";
import { useGameStore, type Camera as DrivingView } from "../../../store/presentation/gameStore";
import { HEROES, useAlphaStore, type PlayMode } from "../../../store/alpha/alphaStore";
import { useHubStore } from "../../hub/hubStore";
import { readDriverEye } from "../../../vehicles/drivers/driverEye";
import { canonicalVehicleId } from "../../../vehicles/vehicleIdentity";
import { vehiclePresentation } from "../../../vehicles/vehiclePresentation";
import type { CameraPoint } from "../../../utils/starterDriverCamera";
import type { GarageDepartureTarget } from "../../preview/garageDepartureTarget";
import { regionalPresentationState } from "../../../store/world/regionalStreamStore";

export type WorldEntryTarget = GarageDepartureTarget & { mode?: PlayMode };
type CameraOwner = DrivingView | "walking" | "inspection" | "editor" | "scope";
type AppliedCamera = {
  playerId: string; vehicle: string; worldId: number | null; frame: number; owner: CameraOwner;
  needsDriverEye: boolean; eye?: CameraPoint;
};
const appliedCameras = new WeakMap<Camera, AppliedCamera>();

// A private mixed room has no regional_manifest or fallback floor. Its
// visible 3D stream binds before the first frame, including the receipt wait.
// Never let another canvas or an earlier map release the current cover.
type SurfaceEntry = { map: MapSnapshot; ready: (x: number, z: number) => boolean };
const privateSurfaces = new WeakMap<Object3D, SurfaceEntry>();
export function bindPrivateSurfaceEntry(scene: Object3D, map: MapSnapshot, ready: SurfaceEntry["ready"]) {
  const entry = { map, ready };
  privateSurfaces.set(scene, entry);
  return () => { if (privateSurfaces.get(scene) === entry) privateSurfaces.delete(scene); };
}

/** Published only after the active controller has applied an authoritative pose.
 * A camera selection or a mounted model cannot stand in for a rendered view. */
export function recordAppliedPlayerCamera(camera: Camera, frame: number, playerId: string,
  vehicle: string | null | undefined, owner: CameraOwner, needsDriverEye = false, eye?: CameraPoint) {
  let applied = appliedCameras.get(camera);
  if (!applied) {
    applied = { playerId, vehicle: "", worldId: null, frame, owner, needsDriverEye };
    appliedCameras.set(camera, applied);
  }
  applied.playerId = playerId;
  applied.vehicle = canonicalVehicleId(vehicle);
  applied.worldId = useNetworkStore.getState().room_id;
  applied.frame = frame;
  applied.owner = owner;
  applied.needsDriverEye = needsDriverEye;
  applied.eye = eye;
}

/** Capture once when a covered recovery starts; later packets cannot replace
 * the account, room or vehicle whose presentation is being prepared. */
export function captureWorldEntryTarget(): WorldEntryTarget | null {
  const net = useNetworkStore.getState(), view = useSocialStore.getState().view;
  const active = view?.alpha?.active;
  const vehicle = net.getMe()?.vehicle_id ?? (active?.world_id === net.room_id
    ? HEROES.find(hero => hero.id === active.hero)?.vehicle : undefined);
  if (!view || net.room_id === null || !net.worldMap || !net.playerId || !vehicle) return null;
  return { worldId: net.room_id, map: net.worldMap, playerId: net.playerId, vehicle,
    ownerId: view.profile.id, careerId: view.profile.active_character_id,
    mode: active?.world_id === net.room_id ? active.mode : useAlphaStore.getState().mode };
}

export function worldEntrySession(target: WorldEntryTarget | null) {
  if (!target) return "loading";
  const net = useNetworkStore.getState(), profile = useSocialStore.getState().view?.profile;
  if (!net.connected || net.playerId !== target.playerId || profile?.id !== target.ownerId ||
      profile.active_character_id !== target.careerId) return "changed";
  return net.room_id === target.worldId && useWorldStore.getState().map?.map_id === target.map ? "ready" : "loading";
}

function visible(object: Object3D | undefined) {
  if (!object) return false;
  for (let parent: Object3D | null = object; parent; parent = parent.parent) if (!parent.visible) return false;
  return true;
}
function heroPresentation(scene: Object3D, playerId: string) {
  if (visible(scene.getObjectByName(`hub-character-unavailable-${playerId}`))) return "failed";
  const avatar = scene.getObjectByName(`hub-avatar-${playerId}`);
  if (!visible(avatar)) return "loading";
  let ready = false;
  avatar!.traverseVisible(root => {
    if (root.userData.hubActorId !== playerId) return;
    root.traverseVisible(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (materials.some(material => material.visible && material.opacity > 0)) ready = true;
    });
  });
  return ready ? "ready" : "loading";
}

/** Both garage departure and recovered sessions reveal the same completed
 * frame. Walkers use their own visible hero/camera; editor and scope owners
 * never wait for a driver's eye that those views intentionally do not use. */
export function worldEntryPresentation(scene: Object3D, camera: Camera, frame: number, target: WorldEntryTarget | null) {
  const session = worldEntrySession(target);
  if (session !== "ready" || !target) return session;
  const regional = regionalPresentationState();
  // Regional errors own a same-world Retry control. They must not take the
  // generic vehicle-failure path while the admitted body is safely held.
  if (regional !== "ready") return "loading";
  const net = useNetworkStore.getState(), me = net.getMe(), hub = useHubStore.getState();
  const game = useGameStore.getState();
  const walking = hub.world === target.worldId && Boolean(hub.actors[target.playerId]) && !game.editor;
  if (target.walking && !walking) return "loading";
  // An empty seat in a walkable room may be a retained walker whose actor
  // packet follows the car snapshot. Wait for that authoritative decision.
  const walkable = useSocialStore.getState().view?.worlds?.find(world => world.id === target.worldId)?.walkable;
  if (walkable && !me?.driver && (hub.world !== target.worldId || hub.tick < 0)) return "loading";
  if (!walking && (!me || canonicalVehicleId(me.vehicle_id) !== canonicalVehicleId(target.vehicle))) return "loading";
  const model = walking ? heroPresentation(scene, target.playerId) : vehiclePresentation(scene, target.playerId, target.vehicle);
  if (model !== "ready") return model;
  const applied = appliedCameras.get(camera);
  if (!applied || applied.playerId !== target.playerId || applied.worldId !== target.worldId || applied.frame !== frame) return "loading";
  const surface = privateSurfaces.get(scene);
  if (surface) {
    const point = walking ? hub.actors[target.playerId].feet : me?.position;
    if (surface.map !== useWorldStore.getState().map || !point || !surface.ready(point[0], point[2])) return "loading";
  }
  if (walking) return applied.owner === "walking" ? "ready" : "loading";
  if (applied.owner === "walking" || applied.vehicle !== canonicalVehicleId(target.vehicle)) return "loading";
  if (["GALLERY", "DEFAULT", "FIRST_PERSON", "BIRDS_EYE"].includes(applied.owner) && applied.owner !== game.camera) return "loading";
  if (applied.needsDriverEye) {
    const hero = heroPresentation(scene, target.playerId);
    if (hero !== "ready") return hero;
    if (!applied.eye || readDriverEye(target.playerId, target.vehicle) !== applied.eye) return "loading";
  }
  return "ready";
}
