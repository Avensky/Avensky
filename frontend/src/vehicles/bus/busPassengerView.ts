import type { Clock } from "three";
import type { riderView } from "../../game/social/busSeat";
import { busSpot, type BusSpot } from "./busLayout.ts";
import { advanceBusMotion, busMotionEye } from "./busMotion.ts";

type Point = [number, number, number];
type Ride = NonNullable<ReturnType<typeof riderView>>;
type Frame = { player: string; room: number | null; driver: string; index: number; progress: number };

// One timeline per canvas, shared by the local hero and its first-person
// camera. Keep it alive through chase mode, missing assets and outfit changes.
const localRides = new WeakMap<Clock, Frame>();

export function localBusProgress(clock: Clock, player: string, spot: BusSpot) {
  const frame = localRides.get(clock);
  if (frame?.player === player && busSpot(frame.index, spot.standing) === spot) return frame.progress;
}

export function createBusPassengerView() {
  const offset: Point = [0, 0, 0], targetOffset: Point = [0, 0, 0];
  let frame: Frame | undefined;
  let owner: Clock | undefined;
  function clear() {
    if (owner && localRides.get(owner) === frame) localRides.delete(owner);
    owner = frame = undefined;
  }
  function update(clock: Clock, player: string, room: number | null, ride: Ride, originY: number, delta: number, reduced: boolean) {
    if (!frame || owner !== clock || frame.driver !== ride.driver || frame.index !== ride.index ||
        frame.player !== player || frame.room !== room) {
      clear();
      frame = { player, room, driver: ride.driver, index: ride.index, progress: Number(ride.standing) };
      owner = clock;
      localRides.set(clock, frame);
    } else {
      frame.progress = advanceBusMotion(frame.progress, ride.standing, delta, reduced);
    }
    // Follow the same cabin-space path as the pelvis. The camera controller
    // applies chassis motion and look rotation later, once per frame.
    const [x, y, z] = busMotionEye(frame.index, frame.progress);
    offset[0] = targetOffset[0] = x;
    offset[1] = targetOffset[1] = y - originY;
    offset[2] = z;
    targetOffset[2] = z + 20;
  }
  return { offset, targetOffset, update, clear };
}
