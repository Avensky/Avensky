import { isElectraGlide } from "../../vehicles/electraFleet.ts";
import { advanceSteering, FINE_TRAVEL } from "../../controls/steeringRamp.ts";
import { VEHICLE_ASSETS, vehicleAssetDefinition } from "../../vehicles/assetCatalog.ts";
import { canonicalVehicleId } from "../../vehicles/vehicleIdentity.ts";
import { vehicleSystems } from "../../vehicles/vehicleSystems.ts";
import normalizedRoad from "../../../../avenlab-server/src/assets/normalized-road.json" with { type:"json" };
import stagingVehicles from "../../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };

export interface VehicleControlInput {
  throttle: number; // [-1..1]
  steer: number; // [-1..1]
  brake: number; // [0..1]
  handbrake: number; // [0..1]
}

export type InputSource =
  | "keyboard"
  | "gamepad"
  | "touch-steering"
  | "touch-throttle"
  | "touch-pedals"
  | "touch-actions"
  | "touch-parking"
  | "ebrake-pull";
const neutralControls = (): VehicleControlInput => ({
  throttle: 0,
  steer: 0,
  brake: 0,
  handbrake: 0,
});
// Device intent lives here, outside React. Only the merged packet goes to Rust.
const analogSources: Record<InputSource, VehicleControlInput> = {
  keyboard: neutralControls(),
  gamepad: neutralControls(),
  "touch-steering": neutralControls(),
  "touch-throttle": neutralControls(),
  "touch-pedals": neutralControls(),
  "touch-actions": neutralControls(),
  "touch-parking": neutralControls(),
  "ebrake-pull": neutralControls(),
};
export const clampControl = (value: number, min: number, max: number) =>
  Number.isFinite(value) && value !== 0
    ? Math.max(min, Math.min(max, value))
    : 0;

const sourcePriority: readonly InputSource[] = [
  "keyboard", "touch-steering", "touch-throttle", "touch-pedals",
  "touch-actions", "touch-parking", "ebrake-pull", "gamepad",
];
const axes = ["throttle", "steer", "brake", "handbrake"] as const;
const merged = neutralControls();

// A digital button may go down and up between two sends. Retain the leading
// edge on the transport clock without delaying physical releases in the HUD.
export const E_BRAKE_MIN_TAP_MS = 60;
const tapUntil = { keyboard: 0, gamepad: 0 };

type TapVehicle = { kind: string; vehicle_id?: string | null; speed: number; parking_brake?: number };

// The server shares "vehicle" between road cars, tracked vehicles and craft.
// Legacy car snapshots may omit the model ID.
function supportsRoadControls({ kind, vehicle_id }: Pick<TapVehicle, "kind" | "vehicle_id">) {
  if (kind !== "vehicle" && kind !== "car") return false;
  if (vehicle_id == null) return kind === "car";
  if (typeof vehicle_id !== "string") return false;
  const id = canonicalVehicleId(vehicle_id);
  if (id.startsWith("review-")) return isElectraGlide(id) || normalizedRoad.some(v => v.id === id);
  if (id.startsWith("stage-")) {
    return stagingVehicles.some(v => v.id === id && v.fleetGroup === "car");
  }
  return Object.hasOwn(VEHICLE_ASSETS, id) && vehicleAssetDefinition(id).group === "land" &&
    vehicleSystems(id) === "road";
}

export function handbrakeAtSend(
  input: Pick<VehicleControlInput, "handbrake" | "brake"> & { parking_brake?: number },
  vehicle: TapVehicle,
  now: number,
): number {
  if (!Number.isFinite(now) || now >= Math.max(tapUntil.keyboard, tapUntil.gamepad)) return input.handbrake;
  if (input.brake > 0 || (input.parking_brake ?? 0) > 0 || (vehicle.parking_brake ?? 0) > 0 ||
      !Number.isFinite(vehicle.speed) || Math.abs(vehicle.speed) * 3.6 <= 5 || !supportsRoadControls(vehicle)) {
    tapUntil.keyboard = tapUntil.gamepad = 0;
    return input.handbrake;
  }
  return 1;
}

const POINTER_INTERVAL_MS = 1000 / 30 + 1; // Allow rounded timestamps at 30 Hz.
let steerOwner: InputSource | undefined;
let steerValue = 0;
let steerStartedAt: number | undefined;
let lastWheelPointAt: number | undefined;
let cableTurn = false;
let steerTime: number | undefined;
let steerModel: string | null | undefined;

export function resetSteering() {
  steerValue = 0;
  steerStartedAt = lastWheelPointAt = undefined;
  cableTurn = false;
  steerTime = undefined;
  steerModel = undefined;
}

// Sample at the input clock, even if no new key or pointer events arrived.
// Keep the raw store available for pointer feedback and ownership checks.
export function steeringAtSend(
  input: Pick<VehicleControlInput, "steer">,
  vehicle: Pick<TapVehicle, "kind" | "vehicle_id">,
  now: number,
): number {
  const target = input.steer;
  if (!Number.isFinite(now) || !Number.isFinite(target)) {
    resetSteering();
    return 0;
  }
  if (steerModel !== vehicle.vehicle_id || (steerTime !== undefined && now < steerTime)) resetSteering();
  steerModel = vehicle.vehicle_id;
  // A press between sends only earns the time it has actually been held.
  const start = steerStartedAt ?? steerTime;
  const dt = start === undefined ? 1 / 60 : (now - start) / 1000;
  steerStartedAt = undefined;
  steerTime = now;
  if (!target || (steerOwner !== "keyboard" && steerOwner !== "touch-steering") ||
      target !== merged.steer || !supportsRoadControls(vehicle)) {
    steerValue = 0;
    return target;
  }
  // The drift brake checks steering on the release tick. Keep the entry
  // response through that tick, including taps entirely between sends.
  const pulling = merged.handbrake > 0 || now < Math.max(tapUntil.keyboard, tapUntil.gamepad);
  if (Math.abs(steerValue) < FINE_TRAVEL && pulling) {
    cableTurn = true;
  }
  steerValue = advanceSteering(steerValue, target, dt, cableTurn ? "standard" : "road");
  return steerValue;
}

// The highest priority nonzero throttle and steer win independently. Brakes
// take the strongest request from any device. The cache stays outside React.
function mergedAnalog(sourceChanged?: InputSource, now?: number): VehicleControlInput {
  if (!Number.isFinite(now)) now = undefined;
  const previous = merged.steer;
  let owner: InputSource | undefined;
  merged.throttle = merged.steer = merged.brake = merged.handbrake = 0;
  for (const source of sourcePriority) {
    const intent = analogSources[source];
    if (!merged.throttle) merged.throttle = intent.throttle;
    if (!merged.steer && intent.steer) {
      merged.steer = intent.steer;
      owner = source;
    }
    merged.brake = Math.max(merged.brake, intent.brake);
    merged.handbrake = Math.max(merged.handbrake, intent.handbrake);
  }
  const touch = sourceChanged === "touch-steering";
  // A 30 Hz drag can skip the center point seen at 60 Hz. Interpolate
  // only between adjacent positions of the same finger. An abrupt full
  // reversal after holding still continues to use the normal unwind.
  let crossingAt: number | undefined;
  if (touch && owner === "touch-steering" && (!steerOwner || steerOwner === owner) &&
      previous * merged.steer <= 0 && now !== undefined && lastWheelPointAt !== undefined &&
      now >= lastWheelPointAt && now - lastWheelPointAt <= POINTER_INTERVAL_MS) {
    crossingAt = lastWheelPointAt + (now - lastWheelPointAt) * previous / (previous - merged.steer);
  }
  if (owner !== steerOwner || crossingAt !== undefined) {
    steerValue = 0;
    cableTurn = false;
    steerStartedAt = crossingAt ?? (owner === sourceChanged ? now : undefined);
  }
  if (touch) lastWheelPointAt = now;
  else if (owner !== "touch-steering") lastWheelPointAt = undefined;
  steerOwner = owner;
  // A pedal stroke can start and end between sends. Cancel only the retained
  // digital edge here, leaving actual cable pressure under the driver's control.
  if (merged.brake > 0) tapUntil.keyboard = tapUntil.gamepad = 0;
  return merged;
}

/** Active request owners at the send sample, including retained digital taps. */
export function activeAnalogSources(now: number): InputSource[] {
  return sourcePriority.filter(source =>
    axes.some(axis => analogSources[source][axis] !== 0) ||
    ((source === "keyboard" || source === "gamepad") && now < tapUntil[source])
  );
}

export function clearAnalogSources() {
  resetSteering();
  tapUntil.keyboard = tapUntil.gamepad = 0;
  for (const source of sourcePriority) analogSources[source] = neutralControls();
  return mergedAnalog();
}

export function updateDeviceAnalog(
  source: InputSource,
  partial: Partial<VehicleControlInput>,
  now?: number,
): Readonly<VehicleControlInput> {
  const intent = analogSources[source];
  let changed = false;
  for (const axis of axes) {
    if (!Object.hasOwn(partial, axis)) continue;
    const value = clampControl(partial[axis] ?? 0, axis === "throttle" || axis === "steer" ? -1 : 0, 1);
    if (intent[axis] !== value) {
      if (axis === "handbrake" && (source === "keyboard" || source === "gamepad")) {
        if (value === 1 && intent.handbrake === 0) {
          tapUntil[source] = (now ?? performance.now()) + E_BRAKE_MIN_TAP_MS;
        } else if (partial.handbrake !== 0) {
          // Fractional or invalid values are never promoted to full pressure.
          tapUntil[source] = 0;
        }
      }
      intent[axis] = value;
      changed = true;
    }
  }
  return changed ? mergedAnalog(source, now) : merged;
}

export function releaseDeviceAnalog(source: InputSource): Readonly<VehicleControlInput> {
  if (source === "keyboard" || source === "gamepad") tapUntil[source] = 0;
  analogSources[source] = neutralControls();
  if (source === "touch-steering") lastWheelPointAt = undefined;
  return mergedAnalog();
}
