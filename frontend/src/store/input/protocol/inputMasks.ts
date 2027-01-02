// VehicleStateFlags — MUST match Rust bit layout
export const VehicleFlags = {
  ENGINE_ON: 1 << 0,
  HEADLIGHTS: 1 << 1,
  BLINKER_LEFT: 1 << 2,
  BLINKER_RIGHT: 1 << 3,
  HAZARDS: 1 << 4,
  ABS: 1 << 5,
  TCS: 1 << 6,
  BOOST: 1 << 7,
  DECK_HOLD: 1 << 8, // Server-owned wheel contact
} as const;

// PlayerFlags — you can expand later
export const PlayerFlags = {
  DYNO: 1 << 2,
  RADIO: 1 << 3,
  HONK: 1 << 4,
  RESET: 1 << 5,
  EQUIPMENT_RAISE: 1 << 6,
  EQUIPMENT_LOWER: 1 << 7,
  STICK_IN: 1 << 8,
  STICK_OUT: 1 << 9,
  BUCKET_CURL: 1 << 10,
  BUCKET_DUMP: 1 << 11,
  CARGO_GRIP: 1 << 12,
  SWING_LEFT: 1 << 13,
  SWING_RIGHT: 1 << 14,
  OPEN_BED: 1 << 15, // Installed pickup configuration, independent of held controls.
} as const;

export const EQUIPMENT_MASK = PlayerFlags.EQUIPMENT_RAISE | PlayerFlags.EQUIPMENT_LOWER |
  PlayerFlags.STICK_IN | PlayerFlags.STICK_OUT | PlayerFlags.BUCKET_CURL |
  PlayerFlags.BUCKET_DUMP | PlayerFlags.CARGO_GRIP | PlayerFlags.SWING_LEFT | PlayerFlags.SWING_RIGHT;

export function setFlag(mask: number, flag: number, enabled: boolean) {
  return enabled ? mask | flag : mask & ~flag;
}

export function hasFlag(mask: number, flag: number) {
  return (mask & flag) !== 0;
}
