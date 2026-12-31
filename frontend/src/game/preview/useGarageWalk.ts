import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Group } from "three";
import { usePersonalGarage } from "../../store/social/personalGarage";
import { useUIStore } from "../../store/menus/uiStore";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { garageWalkLandmarks } from "./garageMenuLandmarks";
import { garageParkingPose, garageParkingFootprint } from "./garageParkingCamera";
import { useGarageParking } from "./garageParkingStore";
import { getGarageMotion } from "./LiveGarage";
import { advanceGarageWalk, garageWalkObstacles, nearbyGarageAction } from "./garageWalk";
import { bindWalker, setGarageReach, walkInput, walkSprinting, type GarageWalker } from "./garageWalkInput";

// Only the displayed room owns movement. Input wakes the demand renderer;
// distance, direction and collision stay out of React's per-frame state.
export function useGarageWalk(pivot: RefObject<Group | null>, walker?: GarageWalker) {
  const layout = usePersonalGarage(s => s.layout);
  const blocked = useUIStore(s => s.screen !== "main" || !!s.overlay || s.mainWorldJoining || s.isModeLoading);
  const editing = useGarageEditor(s => !!s.page);
  const driving = useGarageParking(s => s.driving || !!s.departurePhase);
  const active = walker && !blocked && !editing && !driving;
  const invalidate = useThree(s => s.invalidate);
  const lastCar = useRef({ x: 0, z: 0, yaw: 0, width: 0, length: 0 });
  const room = useMemo(() => ({
    obstacles: garageWalkObstacles(layout, garageParkingPose, garageParkingFootprint),
    stations: garageWalkLandmarks(layout),
  }), [layout]);

  useLayoutEffect(() => {
    const actor = pivot.current;
    if (!actor) return;
    if (!walker) {
      actor.position.set(0, 0, 0);
      return;
    }
    if (!active) return;
    walker.enterRoom(room.obstacles, garageParkingPose, garageParkingFootprint.width);
    actor.position.set(walker.x, 0, walker.z);
    actor.rotation.set(0, walker.yaw, 0);
    const motion = getGarageMotion();
    motion.onFoot = true;
    motion.steer = (angle, tilt) => {
      if (!actor.userData.actorAsset?.available) return;
      walker.turn(angle, tilt);
      invalidate();
    };
    const release = bindWalker(invalidate, walker, () => !!actor.userData.actorAsset?.available);
    invalidate();
    return () => {
      motion.cancelSteering?.();
      motion.steer = undefined;
      motion.onFoot = false;
      release();
      walker.leaveRoom(useGarageParking.getState().driving);
    };
  }, [active, invalidate, pivot, room, walker]);

  useFrame((_, delta) => {
    const actor = pivot.current;
    if (!active || !walker || !actor) return;
    if (!actor.userData.actorAsset?.available) {
      setGarageReach();
      return;
    }
    const { x, y } = walkInput();
    const car = lastCar.current;
    const changed = car.width !== garageParkingFootprint.width || car.length !== garageParkingFootprint.length ||
      car.x !== garageParkingPose.x || car.z !== garageParkingPose.z || car.yaw !== garageParkingPose.yaw;
    if (changed) Object.assign(car, garageParkingPose, garageParkingFootprint);
    // Resolve a changed bay separately so a loading truck cannot add a
    // phantom stride or swap the direction of the animation.
    if (changed) advanceGarageWalk(walker, 0, 0, room.obstacles);
    if (Math.hypot(x, y) >= .01) {
      walker.step(x, y, delta, room.obstacles, walkSprinting());
      invalidate();
    } else walker.stop();
    actor.rotation.set(0, walker.yaw, 0);
    actor.position.set(walker.x, 0, walker.z);
    setGarageReach(nearbyGarageAction(walker, room.stations, garageParkingPose, garageParkingFootprint));
  }, -2);
}
