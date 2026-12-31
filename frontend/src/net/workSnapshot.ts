import { supportsWorkEquipment } from "../vehicles/tools/workVehicles.ts";

type Carrier = { vehicle_id?: unknown; work_pose?: unknown };
export function validWorkPose(entity: Carrier) {
  const pose = entity.work_pose;
  return pose === undefined || (supportsWorkEquipment(entity.vehicle_id) &&
    typeof pose === "number" && Number.isInteger(pose) && pose >= 0 && pose <= 255);
}

// Every compact frame carries its own capability rows, including stowed
// equipment. Write only to new entities, never into a delta base.
export function unpackWorkPoses(timing: Record<string, unknown>, entities: Carrier[]) {
  const { work_poses: rows, ...rest } = timing;
  if (!Array.isArray(rows) || rows.length > entities.length) throw Error("Invalid work equipment table");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isSafeInteger(row[0]) ||
        row[0] < 0 || row[0] >= entities.length || row[1] === undefined) throw Error("Invalid work equipment row");
    const car = entities[row[0]];
    if (car.work_pose !== undefined || !validWorkPose({vehicle_id: car.vehicle_id, work_pose: row[1]}))
      throw Error("Invalid work equipment position");
    car.work_pose = row[1];
  }
  return rest;
}
