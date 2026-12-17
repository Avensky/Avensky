// Server resource_mask from powertrain.rs and state.rs. Separate from input flags.
export const ResourceFlags = {
  STARTING: 1,
  HOT: 2,
  LOW_FUEL: 4,
  STARVED: 8,
  DAMAGED: 16,
  HEAT_LOCK: 32,
  THERMAL_RECOVERY:64,
  BLINK_STRESS:128,
  CAN_CHANGE_HERO: 1 << 8,
  DRIVELINE_BIND: 1 << 9,
  BRAKES_HOT: 1 << 10,
  TRAILER_SWAY_BRAKING: 1 << 11,
} as const;
