export const parkingReasons = {
  red_curb: "Red curb",
  hydrant: "Blocking a fire hydrant",
  traffic: "Blocking traffic",
  breakdown: "Broken down",
  unattended: "Unattended outside a parking area",
} as const;

export type ParkingReason = keyof typeof parkingReasons;
export function parkingReturnInstruction(reason: ParkingReason) {
  const distance = reason === "unattended" ? 60 : 8;
  return `Return within ${distance} m of your car before pickup.`;
}

type ParkingCall = { id: string; vehicle: string; name: string; reason: ParkingReason; x: number; z: number };
export type ParkingTow = {
  calls: (ParkingCall & { distance_m: number; y?: number })[];
  active: null | (ParkingCall & (
    { stage?: undefined; role: "driver" | "owner"; can_deliver: boolean } |
    { stage: "awaiting_bay"; role: "owner"; can_deliver: false; overflow: boolean; can_reclaim: boolean; y: number }
  ));
  warning: null | { reason: ParkingReason; remaining_s: number };
};
