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

export function handbrakeAtSend(
  input: Pick<VehicleControlInput, "handbrake" | "brake"> & { parking_brake?: number },
  vehicle: { kind: string; speed: number },
  now: number,
): number {
  if (input.brake > 0 || (input.parking_brake ?? 0) > 0 || vehicle.kind !== "car" ||
      !Number.isFinite(vehicle.speed) || Math.abs(vehicle.speed) * 3.6 <= 5) {
    tapUntil.keyboard = tapUntil.gamepad = 0;
    return input.handbrake;
  }
  return now < Math.max(tapUntil.keyboard, tapUntil.gamepad) ? 1 : input.handbrake;
}

// The highest priority nonzero throttle and steer win independently. Brakes
// take the strongest request from any device. The cache stays outside React.
function mergedAnalog(): VehicleControlInput {
  merged.throttle = merged.steer = merged.brake = merged.handbrake = 0;
  for (const source of sourcePriority) {
    const intent = analogSources[source];
    if (!merged.throttle) merged.throttle = intent.throttle;
    if (!merged.steer) merged.steer = intent.steer;
    merged.brake = Math.max(merged.brake, intent.brake);
    merged.handbrake = Math.max(merged.handbrake, intent.handbrake);
  }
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
  return changed ? mergedAnalog() : merged;
}

export function releaseDeviceAnalog(source: InputSource): Readonly<VehicleControlInput> {
  if (source === "keyboard" || source === "gamepad") tapUntil[source] = 0;
  analogSources[source] = neutralControls();
  return mergedAnalog();
}
