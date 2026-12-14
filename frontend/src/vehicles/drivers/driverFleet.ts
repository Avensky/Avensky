import { Matrix4, Object3D, Sphere, Vector3, type Camera } from "three";
import type { DriverAppearance } from "../../game/characters/driverAppearance";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import type { RosterEntity } from "../rosterSelector";
import { createDriverBatch, createDriverPalette, updateDriverPalette } from "./driverBatch.ts";
import { driverCabin } from "./driverCabin.ts";
import { passengerAppearance, passengerCabin, type PassengerCar, type PlayerPassenger } from "./rideSharePassengers.ts";
import { driverVisible } from "./driverVisibility.ts";
import { createVehicleViewFrames, type VehicleViewFrame } from "./vehicleViewFrames.ts";

type Sources = {
  pose: (id: string) => Pick<PhysicsEntitySnapshot, "position" | "rotation"> | null;
  appearance: (id: string) => DriverAppearance | null | undefined;
  offset: (car: RosterEntity, out: Vector3) => void;
};

/** The fleet owns all working memory; moving drivers only rewrite changed
 * instance data. Sources read live snapshots without a React subscription. */
export function createDriverFleet(cars: readonly RosterEntity[], sources: Sources) {
  const rows = cars.flatMap(car => {
    const cabin = driverCabin(car.vehicle_id);
    return cabin ? [{ car: { ...car, vehicle_id: cabin.model }, cabin }] : [];
  });
  return createOccupantFleet(rows, sources, "driver");
}

export function createPassengerFleet(cars: readonly RosterEntity[], parties: readonly PassengerCar[], sources: Sources,
  players: readonly PlayerPassenger[] = []) {
  const roster = new Map(cars.map(car => [car.id, car]));
  const occupied = new Set(players.map(p => p.driver + ":" + p.seat));
  const rows: Occupant[] = parties.flatMap(({ player, seats }) => {
    const car = roster.get(player);
    if (!car) return [];
    return seats.flatMap(seat => {
      if (occupied.has(player + ":" + seat)) return [];
      const cabin = passengerCabin(car.vehicle_id, seat);
      return cabin ? [{ car: { ...car, vehicle_id: cabin.model }, cabin, appearance: passengerAppearance(player, seat) }] : [];
    });
  });
  for (const { driver, seat, rider } of players) {
    const car = roster.get(driver), cabin = car && passengerCabin(car.vehicle_id, seat);
    if (car && cabin) rows.push({ car: { ...car, vehicle_id: cabin.model }, cabin, occupantId: rider });
  }
  return createOccupantFleet(rows, sources, "passenger");
}

type Occupant = { car: RosterEntity; cabin: NonNullable<ReturnType<typeof driverCabin>>; appearance?: DriverAppearance; occupantId?: string };
function createOccupantFleet(occupants: Occupant[], sources: Sources, poseKind: "driver" | "passenger") {
  const rows = occupants.map(row => ({ ...row, palette: createDriverPalette(), visible: false }));
  const batch = createDriverBatch(rows.length, poseKind);
  const body = new Object3D(), offset = new Vector3(), matrix = new Matrix4();
  const sphere = new Sphere(), point = new Vector3(), prepareViews = createVehicleViewFrames();
  let views: readonly VehicleViewFrame[] = [];
  let nextVisibility = 0;
  return {
    root: batch.root,
    batches: batch.batches,
    update(camera: Camera, viewportHeight: number, elapsed: number, lowDetail: boolean) {
      const checkVisibility = elapsed >= nextVisibility;
      if (checkVisibility) {
        nextVisibility = elapsed + .10;
        views = prepareViews(camera, viewportHeight);
      }
      batch.begin();
      for (const row of rows) {
        const appearance = row.appearance ?? sources.appearance(row.occupantId ?? row.car.id);
        if (!appearance) { row.visible = false; continue; }
        // Culled occupants need no interpolation/matrix work between polls.
        if (!checkVisibility && !row.visible) continue;
        const pose = sources.pose(row.car.id);
        if (!pose) { row.visible = false; continue; }
        body.position.fromArray(pose.position);
        body.quaternion.fromArray(pose.rotation);
        sources.offset(row.car, offset);
        body.position.add(offset.applyQuaternion(body.quaternion));
        body.updateMatrix();
        matrix.multiplyMatrices(body.matrix, appearance.headwear === "hat" ? row.cabin.hat : row.cabin.bare);
        if (checkVisibility) {
          sphere.center.set(0, .26, .10).applyMatrix4(matrix);
          sphere.radius = .74 * row.cabin.units;
          row.visible = views.some(view => {
            point.copy(sphere.center).applyMatrix4(view.camera.matrixWorldInverse);
            const depth = -point.z, perspective = view.camera.projectionMatrix.elements[15] === 0;
            const pixels = .88 * row.cabin.units * view.height * .5 * view.camera.projectionMatrix.elements[5] / (perspective ? Math.max(.01, depth) : 1);
            return driverVisible(pixels, depth > 0 && view.frustum.intersectsSphere(sphere), row.visible, lowDetail);
          });
        }
        if (!row.visible) continue;
        updateDriverPalette(row.palette, appearance);
        batch.add(matrix, appearance, row.palette);
      }
      batch.end();
    },
    dispose: batch.dispose,
  };
}
