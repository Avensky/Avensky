import { useLayoutEffect, useMemo, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { usePersonalGarage } from "../../store/social/personalGarage";
import { useUIStore } from "../../store/menus/uiStore";
import { MAIN_MENU_ITEMS } from "../menus/menuItems";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { focusGarageMenuMarker } from "./garageMenuMarkers";
import { garageMenuLandmarks } from "./garageMenuLandmarks";
import { garageParkingPose, garageParkingFootprint } from "./garageParkingCamera";
import { useGarageParking } from "./garageParkingStore";
import { getGarageMotion } from "./LiveGarage";
import { advanceGarageWalk, garageWalkObstacles } from "./garageWalk";
import { bindWalker, walkInput, type GarageWalker } from "./garageWalkInput";

// Only the displayed room owns movement. Input wakes the demand renderer;
// distance, direction and collision stay out of React's per-frame state.
export function useGarageWalk(pivot: RefObject<Group | null>, walker?: GarageWalker) {
  const layout = usePersonalGarage(s => s.layout);
  const blocked = useUIStore(s => s.screen !== "main" || !!s.overlay || s.mainWorldJoining || s.isModeLoading);
  const editing = useGarageEditor(s => !!s.page);
  const driving = useGarageParking(s => s.driving || !!s.departurePhase);
  const active = walker && !blocked && !editing && !driving;
  const invalidate = useThree(s => s.invalidate);
  const room = useMemo(() => ({
    obstacles: garageWalkObstacles(layout, garageParkingPose, garageParkingFootprint),
    stations: garageMenuLandmarks(layout, garageParkingPose), forward: new Vector3(),
  }), [layout]);

  useLayoutEffect(() => {
    const actor = pivot.current;
    if (!actor) return;
    if (!walker) {
      actor.position.set(0, 0, 0);
      return;
    }
    if (!active) return;
    advanceGarageWalk(walker, 0, 0, room.obstacles);
    actor.position.set(walker.x, 0, walker.z);
    actor.rotation.set(0, walker.yaw, 0);
    const release = bindWalker(invalidate);
    invalidate();
    return () => { release(); walker.stop(); };
  }, [active, invalidate, pivot, room, walker]);

  useFrame(({ camera }, delta) => {
    const actor = pivot.current;
    if (!active || !walker || !actor || !actor.userData.actorAsset?.available) return;
    const { x, y } = walkInput();
    const speed = Math.hypot(x, y);
    if (speed < .01) {
      walker.stop(actor.rotation.y);
      return;
    }
    const forward = camera.getWorldDirection(room.forward).setY(0).normalize();
    walker.step(x, y, forward, getGarageMotion().yaw, delta, room.obstacles);
    actor.position.set(walker.x, 0, walker.z);
    if (walker.moving) {
      actor.rotation.set(0, walker.yaw, 0);
      // Approaching a station highlights it. Only an explicit press opens it.
      let nearest = -1, best = Infinity;
      for (const [index, item] of MAIN_MENU_ITEMS.entries()) {
        const car = item.id === "vehicle";
        const point = car ? garageParkingPose : null;
        const anchor = room.stations[item.id];
        const separation = Math.hypot(walker.x - (point?.x ?? anchor[0]), walker.z - (point?.z ?? anchor[2]));
        const reach = car ? Math.max(2, garageParkingFootprint.width / 2 + 1.05) : 1.85;
        if (separation < reach && separation < best) { best = separation; nearest = index; }
      }
      if (walker.approach(nearest)) {
        useUIStore.getState().setActiveMenuIndex(nearest);
        focusGarageMenuMarker(MAIN_MENU_ITEMS[nearest].id);
      }
    }
    invalidate();
  }, -2);
}
