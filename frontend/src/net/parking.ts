import { requestSocial } from "./socialClient";

export type ParkingMap = { world_id: number; revision: string };
type ParkingBay = { id: string; name: string; position: [number, number, number] };
type ParkingStatus = ParkingMap & { available: boolean; bay: ParkingBay | null };
export type ParkingAction = "parking_get" | "parking_reserve" | "parking_release" | "parking_return";

export async function requestParking(action: ParkingAction, { world_id, revision }: ParkingMap) {
  // Only the server chooses a stall or a return pose from the live car.
  const result = await requestSocial(action, action === "parking_get" ? { world_id } : { world_id, revision });
  const parking = result.parking as ParkingStatus | undefined;
  if (!parking || parking.world_id !== world_id || parking.revision !== revision)
    throw Error("The parking layout changed. Reopen Parking after the map loads.");
  if (!parking.available) throw Error("This world has no available parking area.");
  const { bay } = parking;
  if (bay !== null && (!bay || typeof bay.id !== "string" || typeof bay.name !== "string" ||
      !Array.isArray(bay.position) || bay.position.length !== 3 || !bay.position.every(Number.isFinite)))
    throw Error("Could not read your reservation. Refresh to try again.");
  return parking;
}
