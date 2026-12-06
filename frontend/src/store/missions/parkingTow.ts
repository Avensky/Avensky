export const parkingReasons = {
  red_curb: "Red curb",
  hydrant: "Blocking a fire hydrant",
  traffic: "Blocking traffic",
  breakdown: "Broken down",
  unattended: "Unattended outside a parking area",
} as const;

export type ParkingReason = keyof typeof parkingReasons;
type ParkingCall = { id: string; vehicle: string; name: string; reason: ParkingReason; x: number; z: number };
export type ParkingTow = {
  calls: (ParkingCall & { distance_m: number })[];
  active: null | (ParkingCall & { role: "driver" | "owner"; can_deliver: boolean });
  warning: null | { reason: ParkingReason; remaining_s: number };
};
