import { centennialPatrolId } from "../vehicles/cosmetics/pickupPatrol.ts";
import { supportsParkedEquipment, supportsWorkEquipment } from "../vehicles/tools/workVehicles.ts";

type Carrier = { vehicle_id?: unknown; work_pose?: unknown; bed_pose?: unknown };
function validByte(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255;
}

export function validWorkPose(entity: Carrier) {
  return entity.work_pose === undefined || (supportsParkedEquipment(entity.vehicle_id) && validByte(entity.work_pose));
}

// The raw JSON format separates pickups so older clients can still read
// the other vehicles. Normalize once on receipt, before interpolation.
export function readWorkPose(entity: Carrier) {
  if (entity.bed_pose === undefined) return validWorkPose(entity);
  if (entity.vehicle_id !== centennialPatrolId || entity.work_pose !== undefined || !validByte(entity.bed_pose)) return false;
  entity.work_pose = entity.bed_pose;
  delete entity.bed_pose;
  return true;
}

function unpack(rows: unknown, entities: Carrier[], pickup: boolean) {
  if (!Array.isArray(rows) || rows.length > entities.length) throw Error("Invalid work equipment table");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isSafeInteger(row[0]) ||
        row[0] < 0 || row[0] >= entities.length || !validByte(row[1])) throw Error("Invalid work equipment row");
    const car = entities[row[0]];
    const eligible = pickup ? car.vehicle_id === centennialPatrolId : supportsWorkEquipment(car.vehicle_id);
    if (!eligible || car.work_pose !== undefined) throw Error("Invalid work equipment position");
    car.work_pose = row[1];
  }
}

// Every compact frame carries its own capability rows, including stowed
// equipment. Write only to new entities, never into a delta base.
export function unpackWorkPoses(timing: Record<string, unknown>, entities: Carrier[]) {
  const { work_poses, bed_poses, ...rest } = timing;
  if ("work_poses" in timing) unpack(work_poses, entities, false);
  if ("bed_poses" in timing) unpack(bed_poses, entities, true);
  return rest;
}
