import { centennialPatrolId } from "../vehicles/cosmetics/pickupPatrol.ts";
import { supportsParkedEquipment, supportsWorkEquipment } from "../vehicles/tools/workVehicles.ts";

export const forkliftId = "stage-forklift";
const signals = ["idle","align","approach","back_up","park","open","raise","level","blocked",
  "empty","full","to_bed","to_forks","moving","release"] as const;
export type ForkTransfer = [height: number, loaded: boolean, signal: typeof signals[number]];
type Carrier = { vehicle_id?: unknown; work_pose?: unknown; bed_pose?: unknown; bed_load?: unknown; fork_transfer?: unknown };
function validByte(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255;
}

export function validWorkPose(entity: Carrier) {
  const { bed_load, work_pose, vehicle_id, fork_transfer } = entity;
  if (fork_transfer !== undefined) {
    if (!Array.isArray(fork_transfer) || fork_transfer.length !== 3 || !validByte(fork_transfer[0]) ||
        typeof fork_transfer[1] !== "boolean" || !signals.includes(fork_transfer[2])) return false;
    if (vehicle_id === forkliftId) return work_pose === undefined && bed_load === undefined;
    if (vehicle_id !== centennialPatrolId || !validByte(bed_load)) return false;
    const signal = fork_transfer[2];
    if (signal === "moving" && (bed_load === 0 || bed_load === 255)) return false;
    if ((signal === "to_bed" || signal === "to_forks") &&
        (work_pose !== 255 || (signal === "to_bed" ? (!fork_transfer[1] || bed_load !== 0)
          : (fork_transfer[1] || bed_load !== 255)))) return false;
  }
  if (bed_load !== undefined && (vehicle_id !== centennialPatrolId || !validByte(bed_load) ||
      work_pose === undefined || (bed_load !== 0 && bed_load !== 255 && work_pose !== 255))) return false;
  return work_pose === undefined || (supportsParkedEquipment(vehicle_id) && validByte(work_pose));
}

// The raw JSON format separates pickups so older clients can still read
// the other vehicles. Normalize once on receipt, before interpolation.
export function readWorkPose(entity: Carrier) {
  if (entity.bed_pose === undefined) return validWorkPose(entity);
  if (entity.vehicle_id !== centennialPatrolId || entity.work_pose !== undefined || !validByte(entity.bed_pose)) return false;
  entity.work_pose = entity.bed_pose;
  delete entity.bed_pose;
  return validWorkPose(entity);
}

function unpack(rows: unknown, entities: Carrier[], table: "work" | "bed" | "load" | "fork") {
  if (!Array.isArray(rows) || rows.length > entities.length) throw Error("Invalid work equipment table");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isSafeInteger(row[0]) ||
        row[0] < 0 || row[0] >= entities.length || (table !== "fork" && !validByte(row[1]))) throw Error("Invalid work equipment row");
    const car = entities[row[0]];
    if (table === "fork") {
      if (car.fork_transfer !== undefined || row[1] === undefined || !validWorkPose({ ...car, fork_transfer: row[1] }))
        throw Error("Invalid fork transfer");
      car.fork_transfer = row[1];
      continue;
    }
    if (table === "load") {
      if (car.bed_load !== undefined || !validWorkPose({ ...car, bed_load: row[1] }))
        throw Error("Invalid pickup load");
      car.bed_load = row[1];
      continue;
    }
    const eligible = table === "bed" ? car.vehicle_id === centennialPatrolId : supportsWorkEquipment(car.vehicle_id);
    if (!eligible || car.work_pose !== undefined) throw Error("Invalid work equipment position");
    car.work_pose = row[1];
  }
}

// Every compact frame carries its own capability rows, including stowed
// equipment. Write only to new entities, never into a delta base.
export function unpackWorkPoses(timing: Record<string, unknown>, entities: Carrier[]) {
  const { work_poses, bed_poses, bed_loads, fork_transfers, ...rest } = timing;
  if ("work_poses" in timing) unpack(work_poses, entities, "work");
  if ("bed_poses" in timing) unpack(bed_poses, entities, "bed");
  if ("bed_loads" in timing) unpack(bed_loads, entities, "load");
  if ("fork_transfers" in timing) unpack(fork_transfers, entities, "fork");
  return rest;
}
