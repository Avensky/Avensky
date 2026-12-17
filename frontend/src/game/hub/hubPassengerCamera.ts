import { Quaternion, Vector3 } from "three";
import type { RideShareSeat } from "../../store/missions/dispatchModel";
import { passengerCabin } from "../../vehicles/drivers/rideSharePassengers.ts";

/** Match the rendered passenger at the carrier's interpolated time. Cache
 * its fitted local head position for the duration of the assignment. */
export function createPassengerCameraFocus() {
  let model: string | null | undefined, seated: RideShareSeat | undefined, fitted = false;
  const local = new Vector3(), rotation = new Quaternion(), forward = new Vector3();
  const focus = { position: new Vector3(), yaw: 0 };
  return (vehicle: string | null | undefined, seat: RideShareSeat,
    pose: { position: readonly number[]; rotation: readonly number[] }, offset: Vector3) => {
    if (vehicle !== model || seat !== seated) {
      model = vehicle;
      seated = seat;
      const cabin = passengerCabin(vehicle, seat);
      fitted = !!cabin;
      if (cabin) local.set(0, .65, -.025).applyMatrix4(cabin.bare);
    }
    if (!fitted) return;
    rotation.fromArray(pose.rotation);
    focus.position.fromArray(pose.position).add(forward.copy(local).add(offset).applyQuaternion(rotation));
    forward.set(0, 0, 1).applyQuaternion(rotation);
    focus.yaw = Math.atan2(forward.x, forward.z);
    return focus;
  };
}
