import { forkliftId, type ForkTransfer } from "../../net/workSnapshot.ts";
import { forkHeight, mountBedPallet } from "./bedPallet.ts";
import { MathUtils, type Object3D } from "three";
import { cargoEquipment } from "./cargoEquipment.ts";
import { serviceEquipment } from "./serviceEquipment.ts";
import { hasFlag, PlayerFlags } from "../../store/input/protocol/inputMasks.ts";
import { centennialPatrolId } from "../cosmetics/pickupPatrol.ts";
import { removeCentennialCamper } from "../cosmetics/pickupEquipment.ts";
import { supportsParkedEquipment } from "./workVehicles.ts";

type Pose = { id: string; vehicle_id?: string | null; work_pose?: number; bed_load?: number; fork_transfer?: ForkTransfer; player_mask?: number };
type Rig = NonNullable<ReturnType<typeof cargoEquipment | typeof serviceEquipment>>;

// Interpolation can land between bytes. Map each interval to the actual rig
// stops so 61 (braced), 128 (half) and 158 (cargo floor) seat exactly.
function travel(byte: number, rig: Rig) {
  if (rig.stops.length === 2) return byte / 255;
  const middle = rig.stops[1].at, split = Math.round(middle * 255);
  return byte <= split ? middle * (byte / split)
    : middle + (1 - middle) * ((byte - split) / (255 - split));
}

// This is the per-entity model clone. Never bind the garage command or
// change the shared snapshot, collision shape or cached source geometry.
export function worldWorkEquipment(root: Object3D, vehicle: string, entity: string) {
  if (vehicle === forkliftId) {
    const carriage = root.getObjectByName("ForkCarriage");
    if (!carriage) return;
    let pumps: ReturnType<typeof mountBedPallet>;
    function reset() {
      pumps?.dispose();
      pumps = undefined;
    }
    function update(pose: Pose, distanceSq: number) {
      const fork = pose.fork_transfer;
      if (!fork || pose.id !== entity || pose.vehicle_id !== vehicle) return reset();
      carriage!.position.y = forkHeight(fork[0]);
      // During the crossing the bed owns the single moving mesh, even on
      // the way back. Only the latched endpoint may show it on the lift.
      if (!fork[1] || fork[2] === "moving" || !(distanceSq <= (pumps ? 90 : 75) ** 2)) return reset();
      pumps ??= mountBedPallet(root, true);
      pumps?.set(fork[0]);
    }
    return { update, reset };
  }
  if (!supportsParkedEquipment(vehicle)) return;
  const pickup = vehicle === centennialPatrolId;
  let refit: (() => void) | undefined;
  let rig: Rig | undefined, current: number | undefined;
  let incompatible = false;
  let pallet: ReturnType<typeof mountBedPallet>;
  function clearPallet() {
    pallet?.dispose();
    pallet = undefined;
  }
  function close() {
    clearPallet();
    rig?.reset();
    rig = undefined;
    current = undefined;
  }
  function reset() {
    close();
    refit?.();
    refit = undefined;
  }
  function update(pose: Pose, distanceSq: number, delta: number, local = true) {
    if (incompatible) return;
    const byte = pose.work_pose;
    if (pose.id !== entity || pose.vehicle_id !== vehicle || byte === undefined ||
        !(byte >= 0 && byte <= 255 && Number.isFinite(byte))) {
      reset();
      return;
    }
    // The driver's saved fittings already own the local shell. Keep a
    // remote truck's silhouette even outside the hinge animation range.
    if (pickup) {
      const bare = !local && hasFlag(pose.player_mask ?? 0, PlayerFlags.OPEN_BED);
      if (bare !== !!refit) {
        refit?.();
        refit = bare ? removeCentennialCamper(root) : undefined;
        current = undefined; // The same byte now refers to a different gate angle.
      }
    }
    // Keep the rig across small camera movements at the detail boundary.
    const range = rig || pallet ? 90 : 75;
    if (!(distanceSq >= 0 && distanceSq <= range * range)) {
      close();
      return;
    }
    // A secured load travels even when the hinges are fully stowed.
    if (pickup) {
      const load = pose.bed_load ?? 0;
      if (load === 255 || (byte === 255 && load > 0 && load < 255)) {
        pallet ??= mountBedPallet(root);
        pallet?.set(load, pose.fork_transfer?.[2] === "moving");
        if (load < 255) current = undefined; // Seat the gate before the first runner arrives.
      } else if (pallet) clearPallet();
    }
    if (!rig) {
      if (byte === 0) {
        current = 0;
        return;
      }
      rig = cargoEquipment(vehicle, root) ?? serviceEquipment(vehicle, root);
      if (!rig) {
        // Pickup panels mount in a layout effect, possibly after the first sample.
        incompatible = !pickup;
        return;
      }
    }
    const target = travel(byte, rig);
    if (current === target) return;
    // Join a motion already in progress at its actual position. Ease small
    // packet steps in both directions and settle exactly at a held stop.
    const next = current === undefined || !(delta > 0) ? target
      : MathUtils.damp(current, target, 30, Math.min(delta, .1));
    current = Math.abs(next - target) < .0002 ? target : next;
    if (current === 0) {
      rig.reset();
      rig = undefined;
    } else rig.set(current);
  }
  return { update, reset };
}
