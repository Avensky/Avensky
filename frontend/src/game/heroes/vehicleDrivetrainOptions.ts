export type TransmissionMode = "manual" | "automatic";
export type VehicleDrivetrainProfile = {
  transmissions: readonly TransmissionMode[];
  defaultTransmission: TransmissionMode | null;
  paddleShifters: boolean;
};

const DEFAULT_PROFILE: VehicleDrivetrainProfile = {
  transmissions: ["automatic"],
  defaultTransmission: "automatic",
  paddleShifters: false,
};

/** Editable preview capabilities per chassis. These are garage build rules,
 * not claims about a vehicle's factory transmission or live physics support. */
export const VEHICLE_DRIVETRAIN_PROFILES: Record<string, VehicleDrivetrainProfile> = {
  ae86: { transmissions: ["manual", "automatic"], defaultTransmission: "manual", paddleShifters: false },
  brz: { transmissions: ["manual", "automatic"], defaultTransmission: "manual", paddleShifters: true },
  camaro: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  supra: { transmissions: ["manual", "automatic"], defaultTransmission: "manual", paddleShifters: true },
  tank: { transmissions: [], defaultTransmission: null, paddleShifters: false },
  sierra: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  fortuner: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: false },
  landcruiser: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: false },
  mini: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  cx30: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  enforcer: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  interceptor: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  charger70: { transmissions: ["manual", "automatic"], defaultTransmission: "automatic", paddleShifters: false },
  skyline34: { transmissions: ["manual", "automatic"], defaultTransmission: "manual", paddleShifters: true },
  timecar: { transmissions: ["automatic"], defaultTransmission: "automatic", paddleShifters: true },
  "hawaii-rescue": { transmissions: [], defaultTransmission: null, paddleShifters: false },
  louisiana: { transmissions: [], defaultTransmission: null, paddleShifters: false },
};

export function drivetrainProfileFor(vehicle: string): VehicleDrivetrainProfile {
  return VEHICLE_DRIVETRAIN_PROFILES[vehicle] ?? DEFAULT_PROFILE;
}
