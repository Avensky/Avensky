import { isEmergencyVehicle } from "./emergencyLenses.ts";
import { emergencyFrame, MAX_EMERGENCY_SNAPSHOT_AGE_MS, type EmergencyMode } from "./emergencySignals.ts";

export type EmergencyReading = { mode: EmergencyMode; changed_at_tick: number };
type Carrier = { id?: unknown; vehicle_id?: unknown; emergency?: unknown; health?: { defeated?:unknown }};
type Snapshot = { tick: number; simulation_time_s?: number; tick_dt_s?: number; received_at_ms?: number; entities: Carrier[] };
export function validEmergencyReading(entity: Carrier, tick: unknown): boolean {
  if (entity.emergency === undefined) return true;
  if (!isEmergencyVehicle(entity.vehicle_id) || !Number.isSafeInteger(tick) || typeof tick !== "number" || tick < 0) return false;
  const e = entity.emergency as Partial<EmergencyReading> | null;
  return !!e && ["off","lights","wail","yelp"].includes(e.mode ?? "") &&
    typeof e.changed_at_tick === "number" && Number.isSafeInteger(e.changed_at_tick) &&
    e.changed_at_tick >= 0 && e.changed_at_tick <= tick;
}
export function unpackEmergencySignals(timing: Record<string,unknown>, entities: Carrier[], tick: unknown) {
  const { emergency_signals: rows, ...rest } = timing;
  if (!Array.isArray(rows) || rows.length > entities.length) throw Error("Invalid emergency table");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isSafeInteger(row[0]) ||
        row[0] < 0 || row[0] >= entities.length || row[1] === undefined) throw Error("Invalid emergency row");
    const entity = entities[row[0]];
    if (entity.emergency !== undefined || !validEmergencyReading({vehicle_id:entity.vehicle_id,emergency:row[1]},tick))
      throw Error("Invalid emergency reading");
    entity.emergency = row[1];
  }
  return rest;
}

/** Latest accepted snapshot + client receipt age, in the room's simulation
 * clock. Never replace receipt time on render; never infer mode from input. */
export function worldEmergencyFrame(snapshot: Snapshot | null | undefined, id: string, connected: boolean,
  now: number, reducedMotion = false) {
  const entity = snapshot?.entities.find(e=>e.id===id);
  const reading = entity?.emergency as EmergencyReading | undefined;
  const age = now - (snapshot?.received_at_ms ?? NaN);
  if (!snapshot || !connected || !entity || !reading || entity.health?.defeated ||
      !validEmergencyReading(entity,snapshot.tick) || !Number.isFinite(age) || age<0 ||
      age>MAX_EMERGENCY_SNAPSHOT_AGE_MS) return emergencyFrame(null,now,reducedMotion);
  const tickMs=(snapshot.tick_dt_s??1/60)*1000;
  if (!Number.isFinite(tickMs) || tickMs<=0) return emergencyFrame(null,now,reducedMotion);
  // The server's phase epoch is not reset by later snapshots of the same mode.
  const receivedAtMs=snapshot.tick*tickMs;
  return emergencyFrame({mode:reading.mode,changedAtMs:reading.changed_at_tick*tickMs,receivedAtMs},
    receivedAtMs+age,reducedMotion);
}
