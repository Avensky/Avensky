import { Sphere, Vector3, type Camera } from "three";
import type { RideShareSeat } from "../../store/missions/dispatchModel";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import type { RosterEntity } from "../rosterSelector";
import type { BusSpot } from "../bus/busLayout";
import { passengerCabin, type PassengerCar, type PlayerPassenger } from "./rideSharePassengers.ts";
import { createVehicleViewFrames } from "./vehicleViewFrames.ts";
import { driverVisible } from "./driverVisibility.ts";

export type RoadPassenger = { seat: RideShareSeat; rider?: string; index: number };

// A stale dispatch poll must never fill a booked player seat twice.
export function roadPassengers(parties: readonly PassengerCar[], players: readonly PlayerPassenger[]) {
  const seats = new Map<string, Map<RideShareSeat, RoadPassenger>>();
  function assign(driver: string, passenger: RoadPassenger) {
    let cabin = seats.get(driver);
    if (!cabin) seats.set(driver, cabin = new Map());
    cabin.set(passenger.seat, passenger);
  }
  for (const party of parties) {
    party.seats.forEach((seat, index) => assign(party.player, { seat, index }));
  }
  for (const { driver, rider, seat } of players) assign(driver, { seat, rider, index: 0 });
  return seats;
}

// The seat catalog stores a hip point. The passenger solver measures from
// the cushion, ten centimetres lower, with both hands resting on the lap.
export function roadPassengerSpot(model: string | null | undefined, seat: RideShareSeat, hat: boolean): BusSpot | undefined {
  const cabin = passengerCabin(model, seat);
  if (!cabin) return;
  const { x, y, z } = new Vector3().setFromMatrixPosition(hat ? cabin.hat : cabin.bare);
  return {
    position: [x, y - .1, z], eye: [x, y + .65, z - .025], floor: y - .36, standing: false,
    left: [.095, .195, .265], right: [-.095, .195, .265],
  };
}

type ReadPose = (id: string) => Pick<PhysicsEntitySnapshot, "position"> | null | undefined;

/** A nearby driver or party has a full rig. Distant cabins stay empty.
 * Keep mirror views and the existing visibility cadence, with a distance
 * band to avoid refitting a rig on every small camera movement. */
export function createCabinVisibility() {
  const views = createVehicleViewFrames(), sphere = new Sphere(new Vector3(), 1.6), point = new Vector3();
  const cameraPosition = new Vector3();
  let last: string[] = [];
  return (cars: readonly RosterEntity[], read: ReadPose, camera: Camera, height: number, low: boolean) => {
    const frames = views(camera, height);
    cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    const next = cars.flatMap(car => {
      const pose = read(car.id);
      if (!pose) return [];
      sphere.center.fromArray(pose.position);
      const mounted = last.includes(car.id);
      const distance = sphere.center.distanceToSquared(cameraPosition);
      const range = (low ? 16 : 30) + (mounted ? 4 : 0);
      if (distance > range * range) return [];
      const visible = distance < 36 || frames.some(view => {
        const { camera, frustum, height } = view;
        const depth = -point.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse).z;
        const projection = camera.projectionMatrix.elements;
        const pixels = .44 * height * projection[5] / (projection[15] === 0 ? Math.max(.01, depth) : 1);
        return driverVisible(pixels, depth > 0 && frustum.intersectsSphere(sphere), mounted, low);
      });
      return visible ? [{ id: car.id, distance }] : [];
    }).sort((a, b) => a.distance - b.distance).slice(0, low ? 2 : 4).map(car => car.id).sort();
    if (next.length !== last.length || next.some((id, i) => last[i] !== id)) last = next;
    return last;
  };
}
